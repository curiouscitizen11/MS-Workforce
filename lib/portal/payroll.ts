import { WEEKEND_PH_NOTE } from "@/lib/portal/award"
import { formatHours } from "@/lib/portal/hours"
import { billedHours, csvEscape, formatBillHours, MINIMUM_BILLED_HOURS } from "@/lib/portal/invoices"
import { splitTimesheetPay } from "@/lib/portal/pay-split"
import { isNswPublicHoliday } from "@/lib/portal/public-holidays"
import { roundHalfUpCents, weekdayIndex } from "@/lib/portal/rate-cards"
import type { PayrollLine, PayrollWorkerTotal, RateSnapshot, Timesheet } from "@/lib/portal/types"

export const DEFAULT_SUPER_PERCENT = 12
export const DEFAULT_WORKERS_COMP_PERCENT = 3.224
export const ORDINARY_HOURS = 8
export const SUPER_CHECK_NOTE = "Check figure only — Xero calculates official super and STP."
export const PENALTY_NOTE =
  "Weekday overtime and meal-break penalty are split on this summary. Weekend and public-holiday rates are not decided. " + WEEKEND_PH_NOTE

export const PAYROLL_CSV_HEADERS = [
  "payroll_export_id",
  "pay_week_start",
  "pay_week_end",
  "pay_day",
  "worker_id",
  "worker_name",
  "work_date",
  "day",
  "start",
  "finish",
  "break_minutes",
  "hours_worked",
  "hours_paid",
  "minimum_4h_applied",
  "fares_day",
  "day_type",
  "flag",
  "pay_rate_snapshot",
  "gross_pay_check",
  "fares_amount",
  "super_check",
  "timesheet_id",
  "ordinary_hours",
  "overtime_first_hours",
  "overtime_after_hours",
  "penalty_hours",
  "meal_allowance",
  "lafha_amount",
  "vehicle_amount",
] as const

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

export type PayrollLineInput = {
  timesheetId: string
  workerId: string
  workerName: string
  workDate: string
  start: string
  finish: string
  breakMinutes: number
  hoursWorked: number
  snapshot: RateSnapshot
  faresDay: number
  laterBreakStart?: string
  workThrough?: string | null
  cribTaken?: boolean | null
  lafhaDays?: number
  vehicleKm?: number
}

export function paidHours(worked: number): number {
  return billedHours(worked)
}

export function payHoursLabel(worked: number, paid: number): string | null {
  if (worked > 0 && worked < MINIMUM_BILLED_HOURS) {
    return formatBillHours(worked) + " hrs worked → " + formatBillHours(paid) + " hrs paid (4-hr minimum)"
  }
  if (worked >= MINIMUM_BILLED_HOURS && paid > worked) {
    return formatBillHours(worked) + " hrs worked → " + formatBillHours(paid) + " hrs paid (30-min increment)"
  }
  return null
}

export function weekdayName(isoDate: string): string {
  return DAY_NAMES[weekdayIndex(isoDate)] || isoDate
}

export function dayTypeFor(workDate: string): string {
  if (isNswPublicHoliday(workDate)) return "NSW public holiday"
  const day = weekdayIndex(workDate)
  if (day === 6) return "Saturday"
  if (day === 0) return "Sunday"
  return "Weekday"
}

export function superPercentOf(snapshot: RateSnapshot): number {
  return snapshot.superPercent && snapshot.superPercent > 0 ? snapshot.superPercent : DEFAULT_SUPER_PERCENT
}

export function workersCompPercentOf(snapshot: RateSnapshot): number {
  return snapshot.workersCompPercent && snapshot.workersCompPercent > 0
    ? snapshot.workersCompPercent
    : DEFAULT_WORKERS_COMP_PERCENT
}

export function superCheckAmount(wages: number, fares: number, percent = DEFAULT_SUPER_PERCENT): number {
  return roundHalfUpCents((percent / 100) * (wages + fares))
}

export function workersCompAmount(wages: number, fares: number, superAmount: number, percent = DEFAULT_WORKERS_COMP_PERCENT): number {
  return roundHalfUpCents((percent / 100) * (wages + fares + superAmount))
}

export function penaltyFlags(workDate: string, hoursWorked: number, hoursPaid: number): string[] {
  const flags: string[] = []
  const minimum = payHoursLabel(hoursWorked, hoursPaid)
  if (minimum) flags.push(minimum)
  if (isNswPublicHoliday(workDate)) flags.push("NSW public holiday")
  const day = weekdayIndex(workDate)
  if (day === 6) flags.push("Saturday")
  if (day === 0) flags.push("Sunday")
  if (hoursPaid > ORDINARY_HOURS || hoursWorked > ORDINARY_HOURS) flags.push("Over 8 hours")
  return flags
}

export function needsPenaltyNote(workDate: string, hoursWorked: number, hoursPaid: number): boolean {
  const day = weekdayIndex(workDate)
  return isNswPublicHoliday(workDate) || day === 6 || day === 0 || hoursPaid > ORDINARY_HOURS || hoursWorked > ORDINARY_HOURS
}

export function faresForSnapshot(snapshot: RateSnapshot, faresDay: number): number {
  if (!faresDay) return 0
  if (!snapshot.faresApplicable) return 0
  if (!(snapshot.dailyFares && snapshot.dailyFares > 0)) return 0
  return roundHalfUpCents(snapshot.dailyFares)
}

export function assignFaresDays(
  sheets: Array<{ workerId: string; workDate: string; start: string; id: string }>,
): Map<string, number> {
  const ordered = [...sheets].sort(
    (left, right) =>
      left.workerId.localeCompare(right.workerId) ||
      left.workDate.localeCompare(right.workDate) ||
      left.start.localeCompare(right.start) ||
      left.id.localeCompare(right.id),
  )
  const seen = new Set<string>()
  const assigned = new Map<string, number>()
  for (const sheet of ordered) {
    const key = sheet.workerId + "|" + sheet.workDate
    if (seen.has(key)) assigned.set(sheet.id, 0)
    else {
      seen.add(key)
      assigned.set(sheet.id, 1)
    }
  }
  return assigned
}

export function buildPayrollLine(input: PayrollLineInput): PayrollLine | { error: string } {
  if (!input.snapshot || !(input.snapshot.payRateUsed > 0)) {
    return { error: "Timesheet " + input.timesheetId + " has no locked pay rate. Never pay at $0." }
  }
  if (input.snapshot.faresApplicable && !(input.snapshot.dailyFares && input.snapshot.dailyFares > 0) && input.faresDay) {
    return { error: "Timesheet " + input.timesheetId + " has fares enabled but no locked daily fares amount." }
  }
  const hoursWorked = roundHalfUpCents(input.hoursWorked)
  const hoursPaid = paidHours(hoursWorked)
  if (!(hoursPaid > 0)) return { error: "Timesheet " + input.timesheetId + " has no hours to pay." }
  const split = splitTimesheetPay({
    workDate: input.workDate,
    start: input.start,
    finish: input.finish,
    breakMinutes: input.breakMinutes,
    laterBreakStart: input.laterBreakStart,
    hoursWorked,
    workThrough: input.workThrough,
    cribTaken: input.cribTaken,
    lafhaDays: input.lafhaDays,
    vehicleKm: input.vehicleKm,
    snapshot: input.snapshot,
    faresDay: input.faresDay,
  })
  const wages = split.wages
  const faresAmount = faresForSnapshot(input.snapshot, input.faresDay)
  const superCheck = superCheckAmount(wages, faresAmount, superPercentOf(input.snapshot))
  const flags = penaltyFlags(input.workDate, hoursWorked, hoursPaid)
  if (split.overtimeHours > 0) flags.push("Overtime " + formatHours(split.overtimeHours) + " hrs")
  if (split.penaltyHours > 0) flags.push("Meal-break penalty " + formatHours(split.penaltyHours) + " hrs")
  if (split.mealAllowance > 0) flags.push("Meal allowance")
  if (split.cribMissed) flags.push("Crib missed +20 min")
  const penalty = needsPenaltyNote(input.workDate, hoursWorked, hoursPaid)
  return {
    timesheetId: input.timesheetId,
    workerId: input.workerId,
    workerName: input.workerName,
    workDate: input.workDate,
    day: weekdayName(input.workDate),
    start: input.start,
    finish: input.finish,
    breakMinutes: input.breakMinutes,
    hoursWorked,
    hoursPaid,
    minimum4hApplied: hoursWorked > 0 && hoursWorked < MINIMUM_BILLED_HOURS,
    faresDay: input.faresDay,
    dayType: dayTypeFor(input.workDate),
    flag: flags.join("; "),
    payRateSnapshot: input.snapshot.payRateUsed,
    grossPayCheck: wages,
    faresAmount,
    superCheck,
    penaltyNote: penalty ? PENALTY_NOTE : "",
    ordinaryHours: split.ordinaryHours,
    overtimeFirstHours: split.overtimeFirstHours,
    overtimeAfterHours: split.overtimeAfterHours,
    penaltyHours: split.penaltyHours,
    overtimeHours: split.overtimeHours,
    mealAllowance: split.mealAllowance,
    cribExtraHours: split.cribExtraHours,
    lafhaAmount: split.lafhaAmount,
    vehicleAmount: split.vehicleAmount,
    allowancesTotal: roundHalfUpCents(split.mealAllowance + split.lafhaAmount + split.vehicleAmount),
  }
}

export function payrollLineInputFromSheet(sheet: Timesheet, faresDay: number): PayrollLineInput | { error: string } {
  if (sheet.status !== "Approved") return { error: "Only approved timesheets can go on a payroll export." }
  if (!sheet.rateSnapshot) return { error: sheet.workerName + " on " + sheet.workDate + " has no locked rate." }
  return {
    timesheetId: sheet.id,
    workerId: sheet.workerId,
    workerName: sheet.workerName,
    workDate: sheet.workDate,
    start: sheet.start,
    finish: sheet.finish,
    breakMinutes: sheet.breakMinutes,
    hoursWorked: sheet.totalHours,
    snapshot: sheet.rateSnapshot,
    faresDay,
    laterBreakStart: sheet.laterBreakStart,
    workThrough: sheet.workThrough,
    cribTaken: sheet.cribTaken,
    lafhaDays: sheet.lafhaDays,
    vehicleKm: sheet.vehicleKm,
  }
}

export function workerTotalsFromLines(lines: PayrollLine[]): PayrollWorkerTotal[] {
  const groups = new Map<string, PayrollWorkerTotal>()
  for (const line of lines) {
    const current = groups.get(line.workerId) || {
      workerId: line.workerId,
      workerName: line.workerName,
      daysAttended: 0,
      hoursWorked: 0,
      hoursPaid: 0,
      grossPayCheck: 0,
      faresAmount: 0,
      superCheck: 0,
      mealAllowance: 0,
      lafhaAmount: 0,
      vehicleAmount: 0,
    }
    current.daysAttended += line.faresDay
    current.hoursWorked = roundHalfUpCents(current.hoursWorked + line.hoursWorked)
    current.hoursPaid = roundHalfUpCents(current.hoursPaid + line.hoursPaid)
    current.grossPayCheck = roundHalfUpCents(current.grossPayCheck + line.grossPayCheck)
    current.faresAmount = roundHalfUpCents(current.faresAmount + line.faresAmount)
    current.superCheck = roundHalfUpCents(current.superCheck + line.superCheck)
    current.mealAllowance = roundHalfUpCents((current.mealAllowance || 0) + (line.mealAllowance || 0))
    current.lafhaAmount = roundHalfUpCents((current.lafhaAmount || 0) + (line.lafhaAmount || 0))
    current.vehicleAmount = roundHalfUpCents((current.vehicleAmount || 0) + (line.vehicleAmount || 0))
    groups.set(line.workerId, current)
  }
  return Array.from(groups.values()).sort((left, right) => left.workerName.localeCompare(right.workerName))
}

export function payrollSummaryCsv(
  exportId: string,
  payWeekStart: string,
  payWeekEnd: string,
  payDay: string,
  lines: PayrollLine[],
  totals: PayrollWorkerTotal[],
): string {
  const rows = [PAYROLL_CSV_HEADERS.join(",")]
  const sorted = [...lines].sort(
    (left, right) => left.workerName.localeCompare(right.workerName) || left.workDate.localeCompare(right.workDate),
  )
  for (const line of sorted) {
    rows.push(
      [
        exportId,
        payWeekStart,
        payWeekEnd,
        payDay,
        line.workerId,
        line.workerName,
        line.workDate,
        line.day,
        line.start,
        line.finish,
        String(line.breakMinutes),
        formatHours(line.hoursWorked),
        formatHours(line.hoursPaid),
        line.minimum4hApplied ? "true" : "false",
        String(line.faresDay),
        line.dayType,
        line.flag,
        line.payRateSnapshot.toFixed(2),
        line.grossPayCheck.toFixed(2),
        line.faresAmount.toFixed(2),
        line.superCheck.toFixed(2),
        line.timesheetId,
        formatHours(line.ordinaryHours || 0),
        formatHours(line.overtimeFirstHours || 0),
        formatHours(line.overtimeAfterHours || 0),
        formatHours(line.penaltyHours || 0),
        (line.mealAllowance || 0).toFixed(2),
        (line.lafhaAmount || 0).toFixed(2),
        (line.vehicleAmount || 0).toFixed(2),
      ]
        .map((cell) => csvEscape(cell))
        .join(","),
    )
  }
  for (const total of totals) {
    rows.push(
      [
        exportId,
        payWeekStart,
        payWeekEnd,
        payDay,
        total.workerId,
        total.workerName,
        "TOTAL",
        "TOTAL",
        "",
        "",
        "",
        formatHours(total.hoursWorked),
        formatHours(total.hoursPaid),
        "",
        String(total.daysAttended),
        "WORKER TOTAL",
        "WORKER TOTAL",
        "",
        total.grossPayCheck.toFixed(2),
        total.faresAmount.toFixed(2),
        total.superCheck.toFixed(2),
        "",
        "",
        "",
        "",
        "",
        (total.mealAllowance || 0).toFixed(2),
        (total.lafhaAmount || 0).toFixed(2),
        (total.vehicleAmount || 0).toFixed(2),
      ]
        .map((cell) => csvEscape(cell))
        .join(","),
    )
  }
  return rows.join("\n")
}

export function nextPayrollExportId(existing: Array<{ id: string }>, payWeekStart: string): string {
  const stamp = payWeekStart.replace(/-/g, "")
  const prefix = "PAY-" + stamp + "-"
  let max = 0
  for (const row of existing) {
    if (!row.id.startsWith(prefix)) continue
    const n = Number(row.id.slice(prefix.length))
    if (Number.isFinite(n) && n > max) max = n
  }
  return prefix + String(max + 1).padStart(3, "0")
}

export function payrollCsvHasForbiddenFields(csv: string): boolean {
  const header = csv.split("\n")[0] || ""
  return /charge|margin|tfn|bank|bsb|superannuation|super_fund|account/i.test(header)
}

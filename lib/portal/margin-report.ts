import { parseCalendarDate } from "@/lib/portal/dates"
import {
  billedHours,
  GST_RATE,
  hoursLabel,
  resolveInvoiceCharge,
} from "@/lib/portal/invoices"
import { splitFromSheet } from "@/lib/portal/pay-split"
import { weekContaining } from "@/lib/portal/pay"
import {
  assignFaresDays,
  faresForSnapshot,
  needsPenaltyNote,
  paidHours,
  payHoursLabel,
  penaltyFlags,
  superCheckAmount,
  superPercentOf,
  workersCompAmount,
  workersCompPercentOf,
  PENALTY_NOTE,
} from "@/lib/portal/payroll"
import { roundHalfUpCents } from "@/lib/portal/rate-cards"
import type { Placement, Timesheet } from "@/lib/portal/types"

export const DIRECT_MARGIN_LABEL = "Direct margin (overheads not deducted)"
export const GST_NOT_INCOME = "GST is never counted as income."

export type ReportRange = {
  from: string
  to: string
  label: string
}

export type MarginLine = {
  timesheetId: string
  workerId: string
  workerName: string
  builderId: string
  builderName: string
  placementRef: string
  workDate: string
  hoursWorked: number
  hoursPaid: number
  hoursBilled: number
  wages: number
  fares: number
  superCheck: number
  workersComp: number
  workerCost: number
  chargeExGst: number
  gst: number
  chargeInclGst: number
  margin: number
  marginPercent: number
  flags: string[]
  provisional: boolean
  penaltyNote: string
  minimumNote: string | null
  ordinaryHours?: number
  overtimeHours?: number
  penaltyHours?: number
  mealAllowance?: number
  lafhaAmount?: number
  vehicleAmount?: number
}

export type MarginTotals = {
  hoursWorked: number
  hoursPaid: number
  hoursBilled: number
  wages: number
  fares: number
  superCheck: number
  workersComp: number
  workerCost: number
  chargeExGst: number
  gst: number
  chargeInclGst: number
  margin: number
  marginPercent: number
}

export type MarginGroup = {
  id: string
  name: string
  totals: MarginTotals
}

export type MarginReport = {
  range: ReportRange
  lines: MarginLine[]
  byWorker: MarginGroup[]
  byBuilder: MarginGroup[]
  overall: MarginTotals
}

export function roundHalfUpPercent(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(value * 100) / 100
}

export function marginPercent(margin: number, chargeExGst: number): number {
  if (!(chargeExGst > 0)) return 0
  return roundHalfUpPercent((margin / chargeExGst) * 100)
}

export function emptyTotals(): MarginTotals {
  return {
    hoursWorked: 0,
    hoursPaid: 0,
    hoursBilled: 0,
    wages: 0,
    fares: 0,
    superCheck: 0,
    workersComp: 0,
    workerCost: 0,
    chargeExGst: 0,
    gst: 0,
    chargeInclGst: 0,
    margin: 0,
    marginPercent: 0,
  }
}

export function addTotals(left: MarginTotals, line: Pick<MarginLine, keyof MarginTotals> | MarginTotals): MarginTotals {
  const next: MarginTotals = {
    hoursWorked: roundHalfUpCents(left.hoursWorked + line.hoursWorked),
    hoursPaid: roundHalfUpCents(left.hoursPaid + line.hoursPaid),
    hoursBilled: roundHalfUpCents(left.hoursBilled + line.hoursBilled),
    wages: roundHalfUpCents(left.wages + line.wages),
    fares: roundHalfUpCents(left.fares + line.fares),
    superCheck: roundHalfUpCents(left.superCheck + line.superCheck),
    workersComp: roundHalfUpCents(left.workersComp + line.workersComp),
    workerCost: roundHalfUpCents(left.workerCost + line.workerCost),
    chargeExGst: roundHalfUpCents(left.chargeExGst + line.chargeExGst),
    gst: 0,
    chargeInclGst: 0,
    margin: 0,
    marginPercent: 0,
  }
  next.gst = roundHalfUpCents(next.chargeExGst * GST_RATE)
  next.chargeInclGst = roundHalfUpCents(next.chargeExGst + next.gst)
  next.margin = roundHalfUpCents(next.chargeExGst - next.workerCost)
  next.marginPercent = marginPercent(next.margin, next.chargeExGst)
  return next
}

export function totalsFromLines(lines: MarginLine[]): MarginTotals {
  return lines.reduce((sum, line) => addTotals(sum, line), emptyTotals())
}

export function rangeForPayWeek(payWeek: string): ReportRange | null {
  const start = payWeek.split(" to ")[0] || payWeek
  const week = weekContaining(start)
  if (payWeek.includes(" to ") && week.label !== payWeek) return null
  return { from: week.start, to: week.end, label: week.label }
}

export function rangeForMonth(month: string): ReportRange | null {
  if (!/^\d{4}-\d{2}$/.test(month)) return null
  const from = month + "-01"
  if (!parseCalendarDate(from)) return null
  const [year, mon] = month.split("-").map(Number)
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate()
  const to = month + "-" + String(last).padStart(2, "0")
  return { from, to, label: month }
}

export function rangeForDates(from: string, to: string): ReportRange | null {
  const start = parseCalendarDate(from)
  const end = parseCalendarDate(to)
  if (!start || !end || start > end) return null
  return { from: start, to: end, label: start + " to " + end }
}

function builderForSheet(placements: Placement[], builders: Array<{ id: string; name: string }>, placementRef: string) {
  const placement = placements.find((row) => row.placementRef.trim() === placementRef.trim())
  if (!placement) return { builderId: "", builderName: "Unlinked placement" }
  const builder = builders.find((row) => row.id === placement.builderId)
  return { builderId: builder?.id || "", builderName: builder?.name || "Unlinked builder" }
}

export function buildMarginLine(
  sheet: Timesheet,
  faresDay: number,
  builder: { builderId: string; builderName: string },
): MarginLine | { error: string } {
  if (sheet.status !== "Approved") return { error: "Only approved timesheets appear on the margin report." }
  if (!sheet.rateSnapshot || !(sheet.rateSnapshot.payRateUsed > 0) || !(sheet.rateSnapshot.chargeRateUsed > 0)) {
    return { error: sheet.workerName + " on " + sheet.workDate + " has no locked rate." }
  }
  const hoursWorked = roundHalfUpCents(sheet.totalHours)
  const hoursPaid = paidHours(hoursWorked)
  const hoursBilled = billedHours(hoursWorked)
  const split = splitFromSheet(sheet, faresDay)
  if ("error" in split) return split
  const wages = split.wages
  const fares = faresForSnapshot(sheet.rateSnapshot, faresDay)
  const allowances = roundHalfUpCents(split.mealAllowance + split.lafhaAmount + split.vehicleAmount)
  const superCheck = superCheckAmount(wages, fares, superPercentOf(sheet.rateSnapshot))
  const workersComp = workersCompAmount(wages, fares, superCheck, workersCompPercentOf(sheet.rateSnapshot))
  const workerCost = roundHalfUpCents(wages + fares + allowances + superCheck + workersComp)
  const charge = resolveInvoiceCharge(sheet.workDate, hoursBilled, sheet.rateSnapshot)
  const ordinaryCharge = split.weekendOrHoliday ? charge.unitAmount : split.ordinaryChargeRate
  const chargeExGst = roundHalfUpCents(
    split.ordinaryHours * ordinaryCharge +
      split.overtimeFirstHours * split.otFirstChargeRate +
      split.overtimeAfterHours * split.otAfterChargeRate +
      split.penaltyHours * split.penaltyChargeRate +
      split.cribExtraHours * split.ordinaryChargeRate +
      split.mealAllowance +
      split.lafhaAmount +
      split.vehicleAmount,
  )
  const gst = roundHalfUpCents(chargeExGst * GST_RATE)
  const chargeInclGst = roundHalfUpCents(chargeExGst + gst)
  const margin = roundHalfUpCents(chargeExGst - workerCost)
  const flags = penaltyFlags(sheet.workDate, hoursWorked, hoursPaid)
  const billedNote = hoursLabel(hoursWorked, hoursBilled)
  if (billedNote && !flags.includes(billedNote)) flags.push(billedNote)
  if (charge.provisional) flags.push("Provisional ordinary charge rate")
  if (split.overtimeHours > 0) flags.push("Overtime " + split.overtimeHours.toFixed(1) + " hrs")
  if (split.penaltyHours > 0) flags.push("Meal-break penalty " + split.penaltyHours.toFixed(1) + " hrs")
  if (split.mealAllowance > 0) flags.push("Meal allowance $" + split.mealAllowance.toFixed(2))
  if (split.lafhaAmount > 0) flags.push("Living away $" + split.lafhaAmount.toFixed(2))
  if (split.vehicleAmount > 0) flags.push("Own vehicle $" + split.vehicleAmount.toFixed(2))
  return {
    timesheetId: sheet.id,
    workerId: sheet.workerId,
    workerName: sheet.workerName,
    builderId: builder.builderId,
    builderName: builder.builderName,
    placementRef: sheet.placementRef,
    workDate: sheet.workDate,
    hoursWorked,
    hoursPaid,
    hoursBilled,
    wages,
    fares,
    superCheck,
    workersComp,
    workerCost,
    chargeExGst,
    gst,
    chargeInclGst,
    margin,
    marginPercent: marginPercent(margin, chargeExGst),
    flags,
    provisional: charge.provisional || needsPenaltyNote(sheet.workDate, hoursWorked, hoursPaid),
    penaltyNote: needsPenaltyNote(sheet.workDate, hoursWorked, hoursPaid) ? PENALTY_NOTE : "",
    minimumNote: payHoursLabel(hoursWorked, hoursPaid),
    ordinaryHours: split.ordinaryHours,
    overtimeHours: split.overtimeHours,
    penaltyHours: split.penaltyHours,
    mealAllowance: split.mealAllowance,
    lafhaAmount: split.lafhaAmount,
    vehicleAmount: split.vehicleAmount,
  }
}

export function buildMarginReport(
  sheets: Timesheet[],
  placements: Placement[],
  builders: Array<{ id: string; name: string }>,
  range: ReportRange,
): MarginReport | { error: string } {
  const approved = sheets.filter((sheet) => sheet.status === "Approved" && sheet.workDate >= range.from && sheet.workDate <= range.to)
  const fares = assignFaresDays(approved)
  const lines: MarginLine[] = []
  for (const sheet of approved.sort((left, right) => left.workDate.localeCompare(right.workDate) || left.workerName.localeCompare(right.workerName))) {
    const built = buildMarginLine(sheet, fares.get(sheet.id) || 0, builderForSheet(placements, builders, sheet.placementRef))
    if ("error" in built) return built
    lines.push(built)
  }
  const workerMap = new Map<string, MarginLine[]>()
  const builderMap = new Map<string, MarginLine[]>()
  for (const line of lines) {
    workerMap.set(line.workerId, [...(workerMap.get(line.workerId) || []), line])
    const key = line.builderId || line.builderName
    builderMap.set(key, [...(builderMap.get(key) || []), line])
  }
  return {
    range,
    lines,
    byWorker: Array.from(workerMap.entries())
      .map(([id, rows]) => ({ id, name: rows[0].workerName, totals: totalsFromLines(rows) }))
      .sort((left, right) => left.name.localeCompare(right.name)),
    byBuilder: Array.from(builderMap.entries())
      .map(([id, rows]) => ({ id, name: rows[0].builderName, totals: totalsFromLines(rows) }))
      .sort((left, right) => left.name.localeCompare(right.name)),
    overall: totalsFromLines(lines),
  }
}


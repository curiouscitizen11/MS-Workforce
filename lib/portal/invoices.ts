import { WEEKEND_PH_NOTE } from "@/lib/portal/award"
import { addDays, formatAuDate } from "@/lib/portal/dates"
import { weekContaining } from "@/lib/portal/pay"
import { splitTimesheetPay } from "@/lib/portal/pay-split"
import { isNswPublicHoliday } from "@/lib/portal/public-holidays"
import { roundHalfUpCents, weekdayIndex } from "@/lib/portal/rate-cards"
import type {
  Builder,
  BuilderReplyStatus,
  InvoiceDraft,
  InvoiceLine,
  InvoiceLineKind,
  Placement,
  RateSnapshot,
  Timesheet,
} from "@/lib/portal/types"

export const GST_RATE = 0.1
export const PAYMENT_TERMS_DAYS = 14
export const ORDINARY_HOURS = 8
export const MINIMUM_BILLED_HOURS = 4
export const SALES_ACCOUNT_CODE = "200"
export const TAX_TYPE = "GST on Income"

export const XERO_INVOICE_HEADERS = [
  "*ContactName",
  "EmailAddress",
  "POAddressLine1",
  "POAddressLine2",
  "POAddressLine3",
  "POAddressLine4",
  "POCity",
  "PORegion",
  "POPostalCode",
  "POCountry",
  "*InvoiceNumber",
  "Reference",
  "*InvoiceDate",
  "*DueDate",
  "InventoryItemCode",
  "*Description",
  "*Quantity",
  "*UnitAmount",
  "Discount",
  "*AccountCode",
  "*TaxType",
  "TrackingName1",
  "TrackingOption1",
  "TrackingName2",
  "TrackingOption2",
  "Currency",
  "BrandingTheme",
] as const

export type InvoiceLineInput = {
  timesheetId: string
  workerId: string
  workerName: string
  role: string
  placementRef: string
  workDate: string
  start: string
  finish: string
  hoursWorked: number
  snapshot: RateSnapshot
  breakMinutes?: number
  breakStart?: string
  laterBreakStart?: string
  workThrough?: string | null
  cribTaken?: boolean | null
  lafhaDays?: number
  vehicleKm?: number
  billFares?: boolean
  faresDay?: number
}

export function formatBillHours(hours: number): string {
  const cents = Math.round(hours * 100) / 100
  if (Math.abs(cents * 10 - Math.round(cents * 10)) < 1e-9) return cents.toFixed(1)
  return cents.toFixed(2)
}

function ceilHalfHour(worked: number): number {
  const scaled = worked * 2
  const nearest = Math.round(scaled)
  if (Math.abs(scaled - nearest) < 1e-8) return nearest / 2
  return Math.ceil(scaled - 1e-10) / 2
}

export function billedHours(worked: number): number {
  if (!Number.isFinite(worked) || worked <= 0) return 0
  if (worked < MINIMUM_BILLED_HOURS) return MINIMUM_BILLED_HOURS
  return ceilHalfHour(worked)
}

export function hoursLabel(worked: number, billed: number): string | null {
  if (worked > 0 && worked < MINIMUM_BILLED_HOURS) {
    return formatBillHours(worked) + " hrs worked → " + formatBillHours(billed) + " hrs billed (4-hr minimum)"
  }
  if (worked >= MINIMUM_BILLED_HOURS && billed > worked) {
    return formatBillHours(worked) + " hrs worked → " + formatBillHours(billed) + " hrs billed (30-min increment)"
  }
  return null
}

export function invoiceDateForPayWeek(payWeekEnd: string): string {
  return addDays(payWeekEnd, 1)
}

export function dueDateForInvoice(invoiceDate: string): string {
  return addDays(invoiceDate, PAYMENT_TERMS_DAYS)
}

export function formatXeroDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-")
  if (!year || !month || !day) return isoDate
  return day + "/" + month + "/" + year
}

export function formatMoney(amount: number): string {
  return "$" + roundHalfUpCents(amount).toFixed(2)
}

export function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) return '"' + value.replace(/"/g, '""') + '"'
  return value
}

function ordinaryCharge(snapshot: RateSnapshot): number {
  return snapshot.chargeRateUsed
}

export function resolveInvoiceCharge(
  workDate: string,
  hoursBilled: number,
  snapshot: RateSnapshot,
): { unitAmount: number; provisional: boolean; rateNote: string } {
  const day = weekdayIndex(workDate)
  const holiday = isNswPublicHoliday(workDate)
  const overtime = hoursBilled > ORDINARY_HOURS
  if (holiday) {
    if (snapshot.publicHolidayChargeRate && snapshot.publicHolidayChargeRate > 0) {
      return {
        unitAmount: snapshot.publicHolidayChargeRate,
        provisional: false,
        rateNote: "Public holiday charge rate applied",
      }
    }
    return {
      unitAmount: ordinaryCharge(snapshot),
      provisional: true,
      rateNote: "PUBLIC HOLIDAY – provisional ordinary rate, check before Xero",
    }
  }
  if (day === 6) {
    if (snapshot.saturdayChargeRate && snapshot.saturdayChargeRate > 0) {
      return {
        unitAmount: snapshot.saturdayChargeRate,
        provisional: false,
        rateNote: "Saturday charge rate applied",
      }
    }
    return {
      unitAmount: ordinaryCharge(snapshot),
      provisional: true,
      rateNote: "SATURDAY – provisional ordinary rate, check weekend charge before Xero",
    }
  }
  if (day === 0) {
    if (snapshot.sundayChargeRate && snapshot.sundayChargeRate > 0) {
      return {
        unitAmount: snapshot.sundayChargeRate,
        provisional: false,
        rateNote: "Sunday charge rate applied",
      }
    }
    return {
      unitAmount: ordinaryCharge(snapshot),
      provisional: true,
      rateNote: "SUNDAY – provisional ordinary rate, check weekend charge before Xero",
    }
  }
  if (overtime) {
    return {
      unitAmount: ordinaryCharge(snapshot),
      provisional: false,
      rateNote: "Weekday overtime is billed on separate lines",
    }
  }
  return { unitAmount: ordinaryCharge(snapshot), provisional: false, rateNote: "" }
}

export function flagsForLine(workDate: string, hoursWorked: number, hoursBilled: number, provisional: boolean, rateNote: string): string[] {
  const flags: string[] = []
  const minimum = hoursLabel(hoursWorked, hoursBilled)
  if (minimum) flags.push(minimum)
  const day = weekdayIndex(workDate)
  if (isNswPublicHoliday(workDate)) flags.push("Public holiday")
  if (day === 6) flags.push("Saturday")
  if (day === 0) flags.push("Sunday")
  if (hoursBilled > ORDINARY_HOURS) flags.push("Over 8 hours")
  if (rateNote) flags.push(rateNote)
  if (provisional && !rateNote.includes("provisional")) flags.push("Provisional ordinary rate")
  return flags
}

export function lineDescription(input: InvoiceLineInput, hoursBilled: number, flags: string[]): string {
  const parts = [
    input.workerName,
    input.role,
    formatAuDate(input.workDate),
    input.start + "–" + input.finish,
  ]
  const minimum = hoursLabel(input.hoursWorked, hoursBilled)
  if (minimum) parts.push(minimum)
  for (const flag of flags) {
    if (minimum && flag === minimum) continue
    parts.push(flag)
  }
  return parts.join(", ")
}

function baseLine(
  input: InvoiceLineInput,
  kind: InvoiceLineKind,
  hoursWorked: number,
  hoursBilled: number,
  unitAmount: number,
  flags: string[],
  provisional: boolean,
  extraDescription?: string,
): InvoiceLine {
  const lineAmount = roundHalfUpCents(hoursBilled * unitAmount)
  const description = extraDescription
    ? [input.workerName, input.role, formatAuDate(input.workDate), extraDescription].join(", ")
    : lineDescription(input, hoursBilled, flags)
  return {
    lineId: input.timesheetId + ":" + kind,
    kind,
    timesheetId: input.timesheetId,
    workerId: input.workerId,
    workerName: input.workerName,
    role: input.role,
    placementRef: input.placementRef,
    workDate: input.workDate,
    start: input.start,
    finish: input.finish,
    hoursWorked,
    hoursBilled,
    unitAmount,
    lineAmount,
    flags,
    provisional,
    minimumApplied: hoursWorked > 0 && hoursWorked < MINIMUM_BILLED_HOURS && kind === "ordinary",
    description,
  }
}

export function buildInvoiceLines(input: InvoiceLineInput): InvoiceLine[] | { error: string } {
  if (!input.snapshot || !(input.snapshot.chargeRateUsed > 0) || !(input.snapshot.payRateUsed > 0)) {
    return { error: "Timesheet " + input.timesheetId + " has no locked charge rate. Never invoice at $0." }
  }
  const hoursWorked = roundHalfUpCents(input.hoursWorked)
  const hoursBilled = billedHours(hoursWorked)
  if (!(hoursBilled > 0)) return { error: "Timesheet " + input.timesheetId + " has no hours to bill." }
  const split = splitTimesheetPay({
    workDate: input.workDate,
    start: input.start,
    finish: input.finish,
    breakMinutes: input.breakMinutes ?? 30,
    breakStart: input.breakStart,
    laterBreakStart: input.laterBreakStart,
    hoursWorked,
    workThrough: input.workThrough,
    cribTaken: input.cribTaken,
    lafhaDays: input.lafhaDays,
    vehicleKm: input.vehicleKm,
    snapshot: input.snapshot,
    faresDay: input.billFares ? input.faresDay || 1 : 0,
  })
  const charge = resolveInvoiceCharge(input.workDate, hoursBilled, input.snapshot)
  if (!(charge.unitAmount > 0) && split.ordinaryHours > 0) {
    return { error: "Timesheet " + input.timesheetId + " resolved to a $0 charge rate. Never invoice at $0." }
  }
  const flags = flagsForLine(input.workDate, hoursWorked, hoursBilled, charge.provisional, charge.rateNote)
  if (split.weekendOrHoliday && !flags.includes(WEEKEND_PH_NOTE)) flags.push(WEEKEND_PH_NOTE)
  const lines: InvoiceLine[] = []
  const ordinaryRate = charge.provisional || weekdayIndex(input.workDate) === 0 || weekdayIndex(input.workDate) === 6 || isNswPublicHoliday(input.workDate)
    ? charge.unitAmount
    : split.ordinaryChargeRate
  if (split.ordinaryHours > 0) {
    lines.push(baseLine(input, "ordinary", hoursWorked, split.ordinaryHours, ordinaryRate, flags, charge.provisional))
  }
  if (split.overtimeFirstHours > 0) {
    lines.push(
      baseLine(
        input,
        "overtime-first",
        hoursWorked,
        split.overtimeFirstHours,
        split.otFirstChargeRate,
        ["Overtime first 2 hours"],
        false,
        "Overtime first 2 hours",
      ),
    )
  }
  if (split.overtimeAfterHours > 0) {
    lines.push(
      baseLine(
        input,
        "overtime-after",
        hoursWorked,
        split.overtimeAfterHours,
        split.otAfterChargeRate,
        ["Overtime after 2 hours"],
        false,
        "Overtime after 2 hours",
      ),
    )
  }
  if (split.penaltyHours > 0) {
    lines.push(
      baseLine(
        input,
        "meal-penalty",
        hoursWorked,
        split.penaltyHours,
        split.penaltyChargeRate,
        ["Host-required meal-break penalty"],
        false,
        "Meal-break penalty (host required)",
      ),
    )
  }
  if (split.cribExtraHours > 0) {
    lines.push(
      baseLine(input, "crib", hoursWorked, split.cribExtraHours, split.ordinaryChargeRate, ["Missed crib break"], false, "Missed crib break 20 min"),
    )
  }
  if (split.mealAllowance > 0) {
    lines.push(baseLine(input, "meal-allowance", hoursWorked, 1, split.mealAllowance, ["Meal allowance at cost"], false, "Meal allowance"))
  }
  if (input.billFares && split.faresAmount > 0) {
    lines.push(baseLine(input, "fares", hoursWorked, 1, split.faresAmount, ["Fares billed separately"], false, "Fares and travel"))
  }
  if (split.lafhaAmount > 0) {
    lines.push(baseLine(input, "lafha", hoursWorked, split.lafhaDays, split.lafhaAmount / Math.max(split.lafhaDays, 1), ["Living away at cost"], false, "Living away from home"))
  }
  if (split.vehicleAmount > 0) {
    lines.push(baseLine(input, "vehicle", hoursWorked, split.vehicleKm, 1, ["Own vehicle at cost"], false, "Own vehicle km"))
  }
  if (!lines.length) return { error: "Timesheet " + input.timesheetId + " has no hours to bill." }
  return lines
}

export function buildInvoiceLine(input: InvoiceLineInput): InvoiceLine | { error: string } {
  const lines = buildInvoiceLines(input)
  if ("error" in lines) return lines
  const ordinary = lines.find((line) => line.kind === "ordinary") || lines[0]
  if (lines.length === 1) return ordinary
  const hoursBilled = billedHours(roundHalfUpCents(input.hoursWorked))
  const charge = resolveInvoiceCharge(input.workDate, hoursBilled, input.snapshot)
  const flags = flagsForLine(input.workDate, roundHalfUpCents(input.hoursWorked), hoursBilled, charge.provisional, charge.rateNote)
  const lineAmount = roundHalfUpCents(lines.reduce((sum, line) => sum + line.lineAmount, 0))
  return {
    ...ordinary,
    hoursBilled,
    unitAmount: charge.unitAmount,
    lineAmount,
    flags,
    description: lineDescription(input, hoursBilled, flags),
  }
}

export function invoiceTotals(lines: InvoiceLine[]): { subtotal: number; gst: number; total: number } {
  const subtotal = roundHalfUpCents(lines.reduce((sum, line) => sum + line.lineAmount, 0))
  const gst = roundHalfUpCents(subtotal * GST_RATE)
  return { subtotal, gst, total: roundHalfUpCents(subtotal + gst) }
}

export function builderReplyFromSheets(sheets: Timesheet[]): BuilderReplyStatus {
  if (sheets.some((sheet) => sheet.siteContactStatus === "disputed")) return "disputed"
  if (sheets.length && sheets.every((sheet) => sheet.siteContactStatus === "confirmed")) return "confirmed"
  return "pending"
}

export function timesheetPayWeekLabel(sheet: Timesheet): string {
  if (sheet.payWeek) return sheet.payWeek
  return weekContaining(sheet.workDate).label
}

export function invoiceLineInputFromSheet(
  sheet: Timesheet,
  role: string,
): InvoiceLineInput | { error: string } {
  if (sheet.status !== "Approved") return { error: "Only approved timesheets can go on a draft invoice." }
  if (!sheet.rateSnapshot) return { error: sheet.workerName + " on " + formatAuDate(sheet.workDate) + " has no locked rate." }
  return {
    timesheetId: sheet.id,
    workerId: sheet.workerId,
    workerName: sheet.workerName,
    role,
    placementRef: sheet.placementRef,
    workDate: sheet.workDate,
    start: sheet.start,
    finish: sheet.finish,
    hoursWorked: sheet.totalHours,
    snapshot: sheet.rateSnapshot,
    breakMinutes: sheet.breakMinutes,
    breakStart: sheet.breakStart,
    laterBreakStart: sheet.laterBreakStart,
    workThrough: sheet.workThrough,
    cribTaken: sheet.cribTaken,
    lafhaDays: sheet.lafhaDays,
    vehicleKm: sheet.vehicleKm,
  }
}

export function xeroInvoiceCsv(drafts: InvoiceDraft[]): string {
  const rows = [XERO_INVOICE_HEADERS.join(",")]
  for (const draft of drafts) {
    if (draft.status === "void") continue
    for (const line of draft.lines) {
      const cells = [
        draft.builderName,
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        "",
        draft.draftNumber,
        draft.poNumber || "",
        formatXeroDate(draft.invoiceDate),
        formatXeroDate(draft.dueDate),
        "",
        line.description,
        String(line.hoursBilled),
        line.unitAmount.toFixed(2),
        "",
        SALES_ACCOUNT_CODE,
        TAX_TYPE,
        "",
        "",
        "",
        "",
        "",
        "",
      ]
      rows.push(cells.map((cell) => csvEscape(cell)).join(","))
    }
  }
  return rows.join("\n")
}

export function nextDraftNumber(existing: InvoiceDraft[], invoiceDate: string): string {
  const stamp = invoiceDate.replace(/-/g, "")
  const prefix = "DRAFT-" + stamp + "-"
  let max = 0
  for (const draft of existing) {
    if (!draft.draftNumber.startsWith(prefix)) continue
    const n = Number(draft.draftNumber.slice(prefix.length))
    if (Number.isFinite(n) && n > max) max = n
  }
  return prefix + String(max + 1).padStart(3, "0")
}

export function builderForPlacement(placements: Placement[], builders: Builder[], placementRef: string): { builder: Builder; placement: Placement } | null {
  const placement = placements.find((row) => row.placementRef.trim() === placementRef.trim())
  if (!placement) return null
  const builder = builders.find((row) => row.id === placement.builderId)
  if (!builder) return null
  return { builder, placement }
}

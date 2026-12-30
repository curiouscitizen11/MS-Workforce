import { formatAuDate, formatSydneyDateTime } from "@/lib/portal/dates"
import { formatBreak, formatHours } from "@/lib/portal/hours"
import type { Timesheet, TimesheetStatus } from "@/lib/portal/types"

export type WorkerShiftRow = {
  id: string
  workDate: string
  workDateLabel: string
  site: string
  suburb: string
  start: string
  finish: string
  breakLabel: string
  hoursLabel: string
  status: TimesheetStatus
  stampedAt: string
  stampedLabel: string
}

const HIDDEN_KEYS = [
  "rateSnapshot",
  "invoiceDraftId",
  "payrollExportId",
  "chargeRateUsed",
  "payRateUsed",
  "signaturePng",
  "supervisorEmail",
] as const

export function workerShiftStamp(sheet: Timesheet): string {
  return sheet.approvedAt || sheet.workerConfirmedAt || sheet.adminManualAt || ""
}

export function toWorkerShiftRow(sheet: Timesheet): WorkerShiftRow {
  const stampedAt = workerShiftStamp(sheet)
  return {
    id: sheet.id,
    workDate: sheet.workDate,
    workDateLabel: formatAuDate(sheet.workDate),
    site: sheet.siteName || sheet.suburb || "Site",
    suburb: sheet.suburb || "",
    start: sheet.start,
    finish: sheet.finish,
    breakLabel: formatBreak(sheet.breakMinutes, sheet.breakStart),
    hoursLabel: formatHours(sheet.totalHours) + " hours",
    status: sheet.status,
    stampedAt,
    stampedLabel: stampedAt ? formatSydneyDateTime(stampedAt) : "",
  }
}

/** Recent timesheets for one worker. Never includes another worker or any charge, invoice or margin field. */
export function workerShiftRows(sheets: Timesheet[], workerId: string): WorkerShiftRow[] {
  return sheets
    .filter((sheet) => sheet.workerId === workerId)
    .slice()
    .sort((left, right) => right.workDate.localeCompare(left.workDate) || right.id.localeCompare(left.id))
    .map(toWorkerShiftRow)
}

export function workerShiftRowIsSafe(row: WorkerShiftRow): boolean {
  const encoded = JSON.stringify(row)
  return HIDDEN_KEYS.every((key) => !encoded.includes(key))
}

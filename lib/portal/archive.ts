import { csvEscape } from "@/lib/portal/invoices"
import { rangeForMonth, rangeForPayWeek, type ReportRange } from "@/lib/portal/margin-report"
import { sydneyParts } from "@/lib/portal/dates"
import { timesheetPayWeekLabel } from "@/lib/portal/invoices"
import type { Store } from "@/lib/portal/store"
import type { AuditEvent, InvoiceDraft, PayrollExport, RateCard, RateSnapshot, Timesheet } from "@/lib/portal/types"
import { buildZip, sha256Hex, type ZipEntry } from "@/lib/portal/zip"

type Fail = { ok: false; error: string }
type Ok<T> = { ok: true } & T

function fail(error: string): Fail {
  return { ok: false, error }
}

function csvFromRows(headers: string[], rows: Array<Array<string | number | boolean | undefined | null>>): string {
  const lines = [headers.map((header) => csvEscape(header)).join(",")]
  for (const row of rows) {
    lines.push(row.map((cell) => csvEscape(cell === undefined || cell === null ? "" : String(cell))).join(","))
  }
  return lines.join("\n")
}

function jsonFile(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n"
}

function sydneyDateOf(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10)
  return sydneyParts(date).iso
}

function inRange(isoDate: string, range: ReportRange): boolean {
  return isoDate >= range.from && isoDate <= range.to
}

function timesheetInArchive(sheet: Timesheet, range: ReportRange, payWeek?: string): boolean {
  if (payWeek) return timesheetPayWeekLabel(sheet) === payWeek
  return inRange(sheet.workDate, range)
}

function invoiceInArchive(draft: InvoiceDraft, range: ReportRange, payWeek?: string): boolean {
  if (payWeek) return draft.payWeek === payWeek
  return draft.payWeekStart <= range.to && draft.payWeekEnd >= range.from
}

function payrollInArchive(row: PayrollExport, range: ReportRange, payWeek?: string): boolean {
  if (payWeek) return row.payWeek === payWeek
  return row.payWeekStart <= range.to && row.payWeekEnd >= range.from
}

function auditInArchive(event: AuditEvent, range: ReportRange): boolean {
  return inRange(sydneyDateOf(event.at), range)
}

function snapshotRows(sheets: Timesheet[]): Array<RateSnapshot & { timesheetId: string; workerId: string; workDate: string }> {
  return sheets
    .filter((sheet) => sheet.rateSnapshot)
    .map((sheet) => ({
      timesheetId: sheet.id,
      workerId: sheet.workerId,
      workDate: sheet.workDate,
      ...(sheet.rateSnapshot as RateSnapshot),
    }))
}

function historyRows(sheets: Timesheet[]) {
  const rows: Array<Record<string, string | number | undefined>> = []
  for (const sheet of sheets) {
    if (sheet.originalSigned) {
      rows.push({
        timesheetId: sheet.id,
        version: 1,
        kind: "original-signed",
        start: sheet.originalSigned.start,
        finish: sheet.originalSigned.finish,
        breakMinutes: sheet.originalSigned.breakMinutes,
        totalHours: sheet.originalSigned.totalHours,
        supervisorName: sheet.originalSigned.supervisorName,
        status: sheet.originalSigned.status,
        approvedAt: sheet.originalSigned.approvedAt,
      })
    }
    for (const [index, correction] of (sheet.corrections || []).entries()) {
      rows.push({
        timesheetId: sheet.id,
        version: index + 2,
        kind: "correction",
        at: correction.at,
        editorId: correction.editorId,
        editorName: correction.editorName,
        reason: correction.reason,
        start: correction.start,
        finish: correction.finish,
        breakMinutes: correction.breakMinutes,
        totalHours: correction.totalHours,
        previousStart: correction.previous.start,
        previousFinish: correction.previous.finish,
        previousBreakMinutes: correction.previous.breakMinutes,
        previousTotalHours: correction.previous.totalHours,
      })
    }
  }
  return rows
}

function timesheetCsv(sheets: Timesheet[]): string {
  return csvFromRows(
    [
      "id",
      "worker_id",
      "worker_name",
      "placement_ref",
      "work_date",
      "start",
      "finish",
      "break_minutes",
      "hours",
      "status",
      "pay_week",
      "invoice_draft_id",
      "payroll_export_id",
      "source",
    ],
    sheets.map((sheet) => [
      sheet.id,
      sheet.workerId,
      sheet.workerName,
      sheet.placementRef,
      sheet.workDate,
      sheet.start,
      sheet.finish,
      sheet.breakMinutes,
      sheet.totalHours,
      sheet.status,
      sheet.payWeek,
      sheet.invoiceDraftId,
      sheet.payrollExportId,
      sheet.source,
    ]),
  )
}

function rateCardCsv(cards: RateCard[]): string {
  return csvFromRows(
    ["id", "level", "role", "pay_rate", "charge_rate", "daily_fares", "super_percent", "workers_comp_percent", "start_date", "end_date"],
    cards.map((card) => [
      card.id,
      card.level,
      card.role,
      card.payRate,
      card.chargeRate,
      card.dailyFares,
      card.superPercent,
      card.workersCompPercent,
      card.startDate,
      card.endDate,
    ]),
  )
}

export function archiveRangeFromQuery(input: { week?: string; month?: string }): ReportRange | Fail {
  if (input.week) {
    const range = rangeForPayWeek(input.week)
    if (!range) return fail("Choose a Thursday to Wednesday pay week.")
    return range
  }
  if (input.month) {
    const range = rangeForMonth(input.month)
    if (!range) return fail("Choose a month as YYYY-MM.")
    return range
  }
  return fail("Choose a pay week or a month.")
}

export async function buildArchiveZip(
  store: Store,
  adminId: string,
  input: { week?: string; month?: string },
  now: Date,
): Promise<Ok<{ zip: Buffer; filename: string }> | Fail> {
  const admin = await store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const range = archiveRangeFromQuery(input)
  if ("ok" in range) return range
  const payWeek = input.week
  const [timesheets, rateCards, invoices, payrolls, audits] = await Promise.all([
    store.timesheets.all(),
    store.rateCards.all(),
    store.invoiceDrafts.all(),
    store.payrollExports.all(),
    store.audits.all(),
  ])
  const sheets = timesheets.filter((sheet) => timesheetInArchive(sheet, range, payWeek))
  const drafts = invoices.filter((draft) => invoiceInArchive(draft, range, payWeek))
  const runs = payrolls.filter((row) => payrollInArchive(row, range, payWeek))
  const events = payWeek
    ? audits.filter((event) => {
        const ids = new Set([...sheets.map((sheet) => sheet.id), ...drafts.map((draft) => draft.id), ...runs.map((row) => row.id)])
        return ids.has(event.target) || auditInArchive(event, range)
      })
    : audits.filter((event) => auditInArchive(event, range))
  const snapshots = snapshotRows(sheets)
  const history = historyRows(sheets)
  const files: Array<{ name: string; body: string }> = [
    { name: "timesheets.json", body: jsonFile(sheets) },
    { name: "timesheets.csv", body: timesheetCsv(sheets) },
    { name: "timesheet-history.json", body: jsonFile(history) },
    {
      name: "timesheet-history.csv",
      body: csvFromRows(
        ["timesheetId", "version", "kind", "start", "finish", "breakMinutes", "totalHours", "reason", "at"],
        history.map((row) => [row.timesheetId, row.version, row.kind, row.start, row.finish, row.breakMinutes, row.totalHours, row.reason, row.at]),
      ),
    },
    { name: "rate-snapshots.json", body: jsonFile(snapshots) },
    {
      name: "rate-snapshots.csv",
      body: csvFromRows(
        ["timesheetId", "workerId", "workDate", "rateCardId", "payRateUsed", "chargeRateUsed", "dailyFares", "superPercent", "workersCompPercent", "snapshotAt"],
        snapshots.map((row) => [
          row.timesheetId,
          row.workerId,
          row.workDate,
          row.rateCardId,
          row.payRateUsed,
          row.chargeRateUsed,
          row.dailyFares,
          row.superPercent,
          row.workersCompPercent,
          row.snapshotAt,
        ]),
      ),
    },
    { name: "rate-cards.json", body: jsonFile(rateCards) },
    { name: "rate-cards.csv", body: rateCardCsv(rateCards) },
    { name: "invoice-drafts.json", body: jsonFile(drafts) },
    {
      name: "invoice-drafts.csv",
      body: csvFromRows(
        ["id", "draftNumber", "builderName", "payWeek", "status", "subtotal", "gst", "total", "voidReason"],
        drafts.map((draft) => [draft.id, draft.draftNumber, draft.builderName, draft.payWeek, draft.status, draft.subtotal, draft.gst, draft.total, draft.voidReason]),
      ),
    },
    { name: "payroll-exports.json", body: jsonFile(runs) },
    {
      name: "payroll-exports.csv",
      body: csvFromRows(
        ["id", "payWeek", "status", "createdAt", "createdByName", "voidReason"],
        runs.map((row) => [row.id, row.payWeek, row.status, row.createdAt, row.createdByName, row.voidReason]),
      ),
    },
    { name: "audit-log.json", body: jsonFile(events) },
    {
      name: "audit-log.csv",
      body: csvFromRows(
        ["id", "at", "actorId", "action", "target", "detail"],
        events.map((event) => [event.id, event.at, event.actorId, event.action, event.target, event.detail]),
      ),
    },
  ]
  const hashes = files.map((file) => ({ name: file.name, sha256: sha256Hex(file.body) }))
  const sums = hashes.map((row) => row.sha256 + "  " + row.name).join("\n") + "\n"
  const manifest = jsonFile({
    generatedAt: now.toISOString(),
    range,
    files: hashes,
  })
  const entries: ZipEntry[] = [
    ...files.map((file) => ({ name: file.name, data: Buffer.from(file.body, "utf8") })),
    { name: "SHA256SUMS.txt", data: Buffer.from(sums, "utf8") },
    { name: "manifest.json", data: Buffer.from(manifest, "utf8") },
  ]
  const zip = buildZip(entries, now)
  const filename = payWeek
    ? "ms-workforce-archive-" + range.from + "-to-" + range.to + ".zip"
    : "ms-workforce-archive-" + (input.month || range.from.slice(0, 7)) + ".zip"
  return { ok: true, zip, filename }
}

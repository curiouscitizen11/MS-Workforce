import { newId } from "@/lib/portal/id"
import { timesheetPayWeekLabel } from "@/lib/portal/invoices"
import { weekContaining } from "@/lib/portal/pay"
import {
  assignFaresDays,
  buildPayrollLine,
  nextPayrollExportId,
  payrollLineInputFromSheet,
  payrollSummaryCsv,
  workerTotalsFromLines,
} from "@/lib/portal/payroll"
import { sensitiveMessage } from "@/lib/portal/privacy"
import type { Store } from "@/lib/portal/store"
import type { PayrollExport, Timesheet } from "@/lib/portal/types"

type Fail = { ok: false; error: string }
type Ok<T> = { ok: true } & T

function fail(error: string): Fail {
  return { ok: false, error }
}

async function audit(store: Store, actorId: string, action: string, target: string, at: string, detail?: string) {
  await store.audits.save({
    id: newId("aud"),
    at,
    actorId,
    action,
    target,
    detail,
  })
}

export async function approvedPayrollSheets(store: Store, payWeek: string): Promise<Timesheet[]> {
  const sheets = await store.timesheets.all()
  return sheets.filter((sheet) => sheet.status === "Approved" && timesheetPayWeekLabel(sheet) === payWeek)
}

export async function eligiblePayrollSheets(store: Store, payWeek: string): Promise<Timesheet[]> {
  const sheets = await approvedPayrollSheets(store, payWeek)
  return sheets.filter((sheet) => !sheet.payrollExportId)
}

export async function activePayrollExport(store: Store, payWeek: string): Promise<PayrollExport | null> {
  const rows = await store.payrollExports.all()
  return rows.find((row) => row.payWeek === payWeek && row.status === "active") || null
}

const payrollWeekLocks = globalThis as unknown as { __mswPayrollWeekLocks?: Map<string, Promise<void>> }

async function withPayWeekLock<T>(payWeek: string, work: () => Promise<T>): Promise<T> {
  if (!payrollWeekLocks.__mswPayrollWeekLocks) payrollWeekLocks.__mswPayrollWeekLocks = new Map()
  const locks = payrollWeekLocks.__mswPayrollWeekLocks
  const previous = locks.get(payWeek) || Promise.resolve()
  let release: () => void = () => undefined
  const current = new Promise<void>((resolve) => {
    release = resolve
  })
  const next = previous.then(() => current)
  locks.set(payWeek, next)
  await previous
  try {
    return await work()
  } finally {
    release()
    if (locks.get(payWeek) === next) locks.delete(payWeek)
  }
}

async function unlockSheets(store: Store, exportId: string, timesheetIds: string[]) {
  for (const id of timesheetIds) {
    const sheet = await store.timesheets.get(id)
    if (!sheet || sheet.payrollExportId !== exportId) continue
    delete sheet.payrollExportId
    await store.timesheets.save(sheet)
  }
}

async function rollbackExport(store: Store, payroll: PayrollExport, lockedIds: string[]) {
  await unlockSheets(store, payroll.id, lockedIds)
  await store.payrollExports.remove(payroll.id)
}

export async function lateApprovedPayrollSheets(store: Store, payWeek: string, exportId: string): Promise<Timesheet[]> {
  const sheets = await approvedPayrollSheets(store, payWeek)
  return sheets.filter((sheet) => sheet.payrollExportId !== exportId)
}

export async function createPayrollExport(
  store: Store,
  adminId: string,
  payWeek: string,
  now: Date,
): Promise<Ok<{ payroll: PayrollExport }> | Fail> {
  return withPayWeekLock(payWeek, () => createPayrollExportLocked(store, adminId, payWeek, now))
}

async function createPayrollExportLocked(
  store: Store,
  adminId: string,
  payWeek: string,
  now: Date,
): Promise<Ok<{ payroll: PayrollExport }> | Fail> {
  const admin = await store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const week = weekContaining(payWeek.split(" to ")[0] || payWeek)
  if (week.label !== payWeek) return fail("Choose a Thursday to Wednesday pay week.")
  const existingActive = await activePayrollExport(store, payWeek)
  if (existingActive) {
    return fail("This pay week already has an active payroll export. Void it before exporting again.")
  }
  const sheets = await eligiblePayrollSheets(store, payWeek)
  if (!sheets.length) return fail("No approved, un-exported timesheets in that pay week.")
  const locked = (await approvedPayrollSheets(store, payWeek)).filter((sheet) => sheet.payrollExportId)
  if (locked.length) return fail("A timesheet in this pay week is already locked to another payroll export.")

  const fares = assignFaresDays(sheets)
  const lines = []
  for (const sheet of sheets.sort((left, right) => left.workerName.localeCompare(right.workerName) || left.workDate.localeCompare(right.workDate))) {
    const input = payrollLineInputFromSheet(sheet, fares.get(sheet.id) || 0)
    if ("error" in input) return fail(input.error)
    const line = buildPayrollLine(input)
    if ("error" in line) return fail(line.error)
    lines.push(line)
  }
  const existing = await store.payrollExports.all()
  const at = now.toISOString()
  const payroll: PayrollExport = {
    id: nextPayrollExportId(existing, week.start),
    payWeek: week.label,
    payWeekStart: week.start,
    payWeekEnd: week.end,
    payDay: week.payDay,
    lines,
    workerTotals: workerTotalsFromLines(lines),
    status: "active",
    createdAt: at,
    createdBy: admin.id,
    createdByName: admin.name,
  }
  const raced = await activePayrollExport(store, payWeek)
  if (raced) return fail("This pay week already has an active payroll export. Void it before exporting again.")
  await store.payrollExports.save(payroll)
  const lockedIds: string[] = []
  for (const sheet of sheets) {
    const latest = await store.timesheets.get(sheet.id)
    if (!latest) {
      await rollbackExport(store, payroll, lockedIds)
      return fail("A timesheet disappeared while the payroll export was being saved.")
    }
    if (latest.payrollExportId) {
      await rollbackExport(store, payroll, lockedIds)
      return fail("Timesheet " + latest.id + " is already on another payroll export.")
    }
    latest.payrollExportId = payroll.id
    await store.timesheets.save(latest)
    lockedIds.push(latest.id)
  }
  const actives = (await store.payrollExports.all()).filter((row) => row.payWeek === payWeek && row.status === "active")
  if (actives.length !== 1 || actives[0].id !== payroll.id) {
    await rollbackExport(store, payroll, lockedIds)
    return fail("This pay week already has an active payroll export. Void it before exporting again.")
  }
  await audit(store, admin.id, "payroll-export-created", payroll.id, at, payroll.payWeek)
  return { ok: true, payroll }
}

export async function voidPayrollExport(
  store: Store,
  adminId: string,
  exportId: string,
  reason: string,
  now: Date,
): Promise<Ok<{ payroll: PayrollExport }> | Fail> {
  const admin = await store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const payroll = await store.payrollExports.get(exportId)
  if (!payroll) return fail("That payroll export was not found.")
  if (payroll.status === "void") return fail("That payroll export is already void.")
  const note = reason.trim()
  if (!note) return fail("Add a reason for voiding this payroll export.")
  if (note.length > 300) return fail("Keep the void reason shorter.")
  const sensitive = sensitiveMessage(note)
  if (sensitive) return fail(sensitive)
  const at = now.toISOString()
  for (const line of payroll.lines) {
    const sheet = await store.timesheets.get(line.timesheetId)
    if (!sheet) continue
    if (sheet.payrollExportId && sheet.payrollExportId !== payroll.id) {
      return fail("Timesheet " + sheet.id + " is locked to a different payroll export.")
    }
    delete sheet.payrollExportId
    await store.timesheets.save(sheet)
  }
  const next: PayrollExport = {
    ...payroll,
    status: "void",
    voidedAt: at,
    voidedBy: admin.id,
    voidedByName: admin.name,
    voidReason: note,
  }
  await store.payrollExports.save(next)
  await audit(store, admin.id, "payroll-export-voided", payroll.id, at, note)
  return { ok: true, payroll: next }
}

export async function exportPayrollCsv(
  store: Store,
  adminId: string,
  input: { exportId?: string; payWeek?: string },
  now: Date,
): Promise<Ok<{ csv: string; filename: string; payroll: PayrollExport }> | Fail> {
  const admin = await store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  let payroll: PayrollExport | null = null
  if (input.exportId) payroll = await store.payrollExports.get(input.exportId)
  else if (input.payWeek) payroll = await activePayrollExport(store, input.payWeek)
  if (!payroll) return fail("Generate a payroll export for this pay week first.")
  if (payroll.status === "void") return fail("A void payroll export cannot be downloaded.")
  await audit(store, admin.id, "payroll-csv-exported", payroll.id, now.toISOString(), payroll.payWeek)
  const filename = "ms-workforce-payroll-" + payroll.payWeekStart + "-to-" + payroll.payWeekEnd + ".csv"
  return {
    ok: true,
    csv: payrollSummaryCsv(payroll.id, payroll.payWeekStart, payroll.payWeekEnd, payroll.payDay, payroll.lines, payroll.workerTotals),
    filename,
    payroll,
  }
}

export function previewPayrollLines(sheets: Timesheet[]): { lines: ReturnType<typeof buildPayrollLine>[]; error?: string } {
  const fares = assignFaresDays(sheets)
  const lines = []
  for (const sheet of sheets) {
    const input = payrollLineInputFromSheet(sheet, fares.get(sheet.id) || 0)
    if ("error" in input) return { lines: [], error: input.error }
    const line = buildPayrollLine(input)
    if ("error" in line) return { lines: [], error: line.error }
    lines.push(line)
  }
  return { lines }
}

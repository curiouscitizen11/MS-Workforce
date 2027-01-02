import { formatAuDate } from "@/lib/portal/dates"
import { newId } from "@/lib/portal/id"
import {
  billedHours,
  buildInvoiceLines,
  builderForPlacement,
  builderReplyFromSheets,
  dueDateForInvoice,
  invoiceDateForPayWeek,
  invoiceLineInputFromSheet,
  invoiceTotals,
  nextDraftNumber,
  timesheetPayWeekLabel,
  xeroInvoiceCsv,
} from "@/lib/portal/invoices"
import { weekContaining } from "@/lib/portal/pay"
import { sensitiveMessage } from "@/lib/portal/privacy"
import type { Store } from "@/lib/portal/store"
import type { InvoiceDraft, Timesheet } from "@/lib/portal/types"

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

function roleForSheet(sheet: Timesheet, placements: { placementRef: string; role: string }[], offers: { id: string; roleName: string }[]): string {
  const offer = offers.find((row) => row.id === sheet.offerId)
  if (offer?.roleName) return offer.roleName
  const placement = placements.find((row) => row.placementRef === sheet.placementRef)
  return placement?.role || ""
}

export async function eligibleInvoiceSheets(store: Store, payWeek: string): Promise<Timesheet[]> {
  const sheets = await store.timesheets.all()
  return sheets.filter(
    (sheet) =>
      sheet.status === "Approved" &&
      !sheet.invoiceDraftId &&
      timesheetPayWeekLabel(sheet) === payWeek,
  )
}

export async function createDraftInvoices(
  store: Store,
  adminId: string,
  payWeek: string,
  now: Date,
): Promise<Ok<{ drafts: InvoiceDraft[] }> | Fail> {
  const admin = await store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const week = weekContaining(payWeek.split(" to ")[0] || payWeek)
  if (week.label !== payWeek) return fail("Choose a Thursday to Wednesday pay week.")
  const [sheets, placements, builders, offers, existing] = await Promise.all([
    eligibleInvoiceSheets(store, payWeek),
    store.placements.all(),
    store.builders.all(),
    store.offers.all(),
    store.invoiceDrafts.all(),
  ])
  if (!sheets.length) return fail("No approved, un-invoiced timesheets in that pay week.")

  const groups = new Map<string, { builderId: string; builderName: string; poNumber?: string; sheets: Timesheet[] }>()
  for (const sheet of sheets) {
    if (sheet.invoiceDraftId) return fail("A timesheet on this list is already locked to a draft invoice.")
    if (!sheet.rateSnapshot || !(sheet.rateSnapshot.chargeRateUsed > 0) || !(sheet.rateSnapshot.payRateUsed > 0)) {
      return fail(sheet.workerName + " on " + formatAuDate(sheet.workDate) + " has no locked rate. Never invoice at $0.")
    }
    const linked = builderForPlacement(placements, builders, sheet.placementRef)
    if (!linked) return fail("Link placement " + sheet.placementRef + " to a builder before invoicing.")
    const current = groups.get(linked.builder.id) || {
      builderId: linked.builder.id,
      builderName: linked.builder.name,
      poNumber: linked.builder.poNumber,
      sheets: [],
    }
    current.sheets.push(sheet)
    groups.set(linked.builder.id, current)
  }

  const invoiceDate = invoiceDateForPayWeek(week.end)
  const dueDate = dueDateForInvoice(invoiceDate)
  const created: InvoiceDraft[] = []
  const at = now.toISOString()

  for (const group of Array.from(groups.values())) {
    const lines = []
    for (const sheet of group.sheets.sort((left, right) => left.workDate.localeCompare(right.workDate) || left.workerName.localeCompare(right.workerName))) {
      const input = invoiceLineInputFromSheet(sheet, roleForSheet(sheet, placements, offers))
      if ("error" in input) return fail(input.error)
      const builder = builders.find((row) => row.id === group.builderId)
      const built = buildInvoiceLines({ ...input, billFares: Boolean(builder?.billFares), faresDay: 1 })
      if ("error" in built) return fail(built.error)
      lines.push(...built)
    }
    const totals = invoiceTotals(lines)
    const draft: InvoiceDraft = {
      id: newId("inv"),
      draftNumber: nextDraftNumber([...existing, ...created], invoiceDate),
      builderId: group.builderId,
      builderName: group.builderName,
      payWeek: week.label,
      payWeekStart: week.start,
      payWeekEnd: week.end,
      invoiceDate,
      dueDate,
      lines,
      subtotal: totals.subtotal,
      gst: totals.gst,
      total: totals.total,
      builderReplyStatus: builderReplyFromSheets(group.sheets),
      status: "draft",
      createdAt: at,
      createdBy: admin.id,
      createdByName: admin.name,
    }
    if (group.poNumber) draft.poNumber = group.poNumber
    await store.invoiceDrafts.save(draft)
    for (const sheet of group.sheets) {
      const latest = await store.timesheets.get(sheet.id)
      if (!latest) return fail("A timesheet disappeared while the draft was being saved.")
      if (latest.invoiceDraftId) return fail("Timesheet " + latest.id + " is already on another draft invoice.")
      latest.invoiceDraftId = draft.id
      await store.timesheets.save(latest)
    }
    await audit(store, admin.id, "invoice-draft-created", draft.id, at, draft.draftNumber + " " + draft.builderName + " " + draft.payWeek)
    created.push(draft)
  }
  return { ok: true, drafts: created }
}

export async function voidDraftInvoice(
  store: Store,
  adminId: string,
  draftId: string,
  reason: string,
  now: Date,
): Promise<Ok<{ draft: InvoiceDraft }> | Fail> {
  const admin = await store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const draft = await store.invoiceDrafts.get(draftId)
  if (!draft) return fail("That draft invoice was not found.")
  if (draft.status === "void") return fail("That draft invoice is already void.")
  if (draft.status === "entered-in-xero" || draft.status === "issued" || draft.status === "paid") {
    return fail("This invoice is already issued. Unlock it only to correct the issued details. Use a credit note in Xero, never a silent void.")
  }
  const note = reason.trim()
  if (!note) return fail("Add a reason for voiding this draft.")
  if (note.length > 300) return fail("Keep the void reason shorter.")
  const sensitive = sensitiveMessage(note)
  if (sensitive) return fail(sensitive)
  const at = now.toISOString()
  for (const line of draft.lines) {
    const sheet = await store.timesheets.get(line.timesheetId)
    if (!sheet) continue
    if (sheet.invoiceDraftId && sheet.invoiceDraftId !== draft.id) {
      return fail("Timesheet " + sheet.id + " is locked to a different draft.")
    }
    delete sheet.invoiceDraftId
    await store.timesheets.save(sheet)
  }
  const next: InvoiceDraft = {
    ...draft,
    status: "void",
    voidedAt: at,
    voidedBy: admin.id,
    voidedByName: admin.name,
    voidReason: note,
  }
  await store.invoiceDrafts.save(next)
  await audit(store, admin.id, "invoice-draft-voided", draft.id, at, note)
  return { ok: true, draft: next }
}

export async function exportDraftInvoiceCsv(
  store: Store,
  adminId: string,
  input: { draftId?: string; payWeek?: string },
  now: Date,
): Promise<Ok<{ csv: string; filename: string; drafts: InvoiceDraft[] }> | Fail> {
  const admin = await store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const all = await store.invoiceDrafts.all()
  let drafts: InvoiceDraft[] = []
  if (input.draftId) {
    const draft = all.find((row) => row.id === input.draftId)
    if (!draft) return fail("That draft invoice was not found.")
    if (draft.status === "void") return fail("A void draft cannot be exported.")
    drafts = [draft]
  } else if (input.payWeek) {
    drafts = all.filter((row) => row.payWeek === input.payWeek && row.status !== "void")
    if (!drafts.length) return fail("No draft invoices for that pay week.")
  } else {
    return fail("Choose a draft invoice or a pay week.")
  }
  const at = now.toISOString()
  const updated: InvoiceDraft[] = []
  for (const draft of drafts) {
    const next = draft.status === "draft" || draft.status === "checked" ? { ...draft, status: "exported" as const, exportedAt: at } : { ...draft, exportedAt: draft.exportedAt || at }
    await store.invoiceDrafts.save(next)
    await audit(store, admin.id, "invoice-csv-exported", draft.id, at, draft.draftNumber)
    updated.push(next)
  }
  const filename = input.draftId
    ? "ms-workforce-invoice-" + updated[0].draftNumber + ".csv"
    : "ms-workforce-invoices-" + (input.payWeek || "week").replace(/\s+/g, "-") + ".csv"
  return { ok: true, csv: xeroInvoiceCsv(updated), filename, drafts: updated }
}

export function previewBilledHours(worked: number): number {
  return billedHours(worked)
}

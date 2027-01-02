import { addDays } from "@/lib/portal/dates"
import { invoiceDraftWindowOpen, invoiceIsIssuedLike, invoiceIsLocked } from "@/lib/portal/builder-invoices"
import { newId } from "@/lib/portal/id"
import { PAYMENT_TERMS_DAYS } from "@/lib/portal/invoices"
import { sensitiveMessage } from "@/lib/portal/privacy"
import type { Store } from "@/lib/portal/store"
import type { InvoiceDraft, InvoiceQuery } from "@/lib/portal/types"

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

function isoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
}

export function dueDateFromIssue(issueDate: string): string {
  return addDays(issueDate, PAYMENT_TERMS_DAYS)
}

export async function markInvoiceIssued(
  store: Store,
  adminId: string,
  draftId: string,
  input: { xeroInvoiceNumber: string; issueDate: string; dueDate?: string },
  now: Date,
): Promise<Ok<{ draft: InvoiceDraft }> | Fail> {
  const admin = await store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const draft = await store.invoiceDrafts.get(draftId)
  if (!draft) return fail("That draft invoice was not found.")
  if (draft.status === "void") return fail("A void draft cannot be marked issued.")
  if (invoiceIsLocked(draft) && invoiceIsIssuedLike(draft)) return fail("This invoice is locked. Unlock it with a reason before changing it.")
  const number = input.xeroInvoiceNumber.trim()
  if (!number) return fail("Enter the Xero invoice number.")
  if (number.length > 40) return fail("Keep the Xero invoice number shorter.")
  if (!isoDate(input.issueDate)) return fail("Enter the issue date.")
  const dueDate = (input.dueDate || "").trim() || dueDateFromIssue(input.issueDate)
  if (!isoDate(dueDate)) return fail("Enter the due date.")
  if (dueDate < input.issueDate) return fail("The due date cannot be before the issue date.")
  const at = now.toISOString()
  const next: InvoiceDraft = {
    ...draft,
    status: draft.status === "paid" ? "paid" : "issued",
    xeroInvoiceNumber: number,
    issueDate: input.issueDate,
    dueDate,
    issuedAt: at,
    issuedBy: admin.id,
    issuedByName: admin.name,
    locked: true,
  }
  await store.invoiceDrafts.save(next)
  await audit(store, admin.id, "invoice-marked-issued", draft.id, at, number + " issued " + input.issueDate + " due " + dueDate)
  return { ok: true, draft: next }
}

export async function markInvoicePaid(
  store: Store,
  adminId: string,
  draftId: string,
  paidOn: string,
  now: Date,
): Promise<Ok<{ draft: InvoiceDraft }> | Fail> {
  const admin = await store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const draft = await store.invoiceDrafts.get(draftId)
  if (!draft) return fail("That draft invoice was not found.")
  if (draft.status === "void") return fail("A void draft cannot be marked paid.")
  if (!invoiceIsIssuedLike(draft) && draft.status !== "paid") return fail("Mark the invoice issued before marking it paid.")
  if (!isoDate(paidOn)) return fail("Enter the paid date.")
  const at = now.toISOString()
  const next: InvoiceDraft = {
    ...draft,
    status: "paid",
    paidOn,
    paidAt: at,
    paidBy: admin.id,
    paidByName: admin.name,
    locked: true,
  }
  await store.invoiceDrafts.save(next)
  await audit(store, admin.id, "invoice-marked-paid", draft.id, at, paidOn)
  return { ok: true, draft: next }
}

export async function unlockIssuedInvoice(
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
  if (!invoiceIsIssuedLike(draft)) return fail("Only an issued invoice can be unlocked.")
  if (!invoiceIsLocked(draft)) return fail("That invoice is already unlocked.")
  const note = reason.trim()
  if (!note) return fail("Add a reason for unlocking this invoice.")
  if (note.length > 300) return fail("Keep the unlock reason shorter.")
  const sensitive = sensitiveMessage(note)
  if (sensitive) return fail(sensitive)
  const at = now.toISOString()
  const next: InvoiceDraft = {
    ...draft,
    locked: false,
    unlockedAt: at,
    unlockedBy: admin.id,
    unlockedByName: admin.name,
    unlockReason: note,
  }
  await store.invoiceDrafts.save(next)
  await audit(store, admin.id, "invoice-unlocked", draft.id, at, note)
  return { ok: true, draft: next }
}

export async function submitInvoiceQuery(
  store: Store,
  builderAccountId: string,
  builderId: string,
  input: { invoiceId: string; note: string; lineId?: string; timesheetId?: string },
  now: Date,
): Promise<Ok<{ query: InvoiceQuery }> | Fail> {
  const account = await store.builderAccounts.get(builderAccountId)
  if (!account || account.status !== "Active" || account.builderId !== builderId) return fail("Builder login is required.")
  const draft = await store.invoiceDrafts.get(input.invoiceId)
  if (!draft || draft.builderId !== builderId || draft.status === "void") return fail("That invoice was not found.")
  if (!invoiceDraftWindowOpen(draft)) return fail("Hours can only be queried while the invoice is still a draft.")
  const note = input.note.trim()
  if (!note) return fail("Add a short note about the hours.")
  if (note.length > 300) return fail("Keep the hours check note shorter.")
  const sensitive = sensitiveMessage(note)
  if (sensitive) return fail(sensitive)
  const lineId = (input.lineId || "").trim()
  const timesheetId = (input.timesheetId || "").trim()
  if (lineId) {
    const line = draft.lines.find((row) => (row.lineId || row.timesheetId + ":" + (row.kind || "ordinary")) === lineId)
    if (!line) return fail("That invoice line was not found.")
  }
  if (timesheetId) {
    const onInvoice = draft.lines.some((row) => row.timesheetId === timesheetId)
    if (!onInvoice) {
      const sheet = await store.timesheets.get(timesheetId)
      if (!sheet || sheet.invoiceDraftId !== draft.id) return fail("That timesheet is not on this invoice.")
    }
  }
  if (!lineId && !timesheetId) return fail("Choose an invoice line or a timesheet to check.")
  const at = now.toISOString()
  const query: InvoiceQuery = {
    id: newId("inq"),
    invoiceId: draft.id,
    builderId,
    note,
    status: "open",
    createdAt: at,
    createdBy: account.id,
    createdByName: account.name,
  }
  if (lineId) query.lineId = lineId
  if (timesheetId) query.timesheetId = timesheetId
  await store.invoiceQueries.save(query)
  await audit(store, account.id, "invoice-hours-queried", draft.id, at, note)
  return { ok: true, query }
}

export async function resolveInvoiceQuery(
  store: Store,
  adminId: string,
  queryId: string,
  now: Date,
): Promise<Ok<{ query: InvoiceQuery }> | Fail> {
  const admin = await store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const query = await store.invoiceQueries.get(queryId)
  if (!query) return fail("That hours check was not found.")
  if (query.status === "resolved") return fail("That hours check is already resolved.")
  const at = now.toISOString()
  const next: InvoiceQuery = {
    ...query,
    status: "resolved",
    resolvedAt: at,
    resolvedBy: admin.id,
    resolvedByName: admin.name,
  }
  await store.invoiceQueries.save(next)
  await audit(store, admin.id, "invoice-query-resolved", query.invoiceId, at, query.id)
  return { ok: true, query: next }
}

export async function queriesForInvoice(store: Store, invoiceId: string): Promise<InvoiceQuery[]> {
  return (await store.invoiceQueries.all())
    .filter((row) => row.invoiceId === invoiceId)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
}

export async function openInvoiceForTimesheet(store: Store, builderId: string, timesheetId: string): Promise<InvoiceDraft | null> {
  const sheet = await store.timesheets.get(timesheetId)
  if (!sheet?.invoiceDraftId) return null
  const draft = await store.invoiceDrafts.get(sheet.invoiceDraftId)
  if (!draft || draft.builderId !== builderId || draft.status === "void") return null
  return draft
}

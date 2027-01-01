import { addDays, formatAuDate, formatAuNumericDate } from "@/lib/portal/dates"
import { formatBillHours, formatMoney } from "@/lib/portal/invoices"
import { workerShortName } from "@/lib/portal/builder-portal"
import type { Store } from "@/lib/portal/store"
import type { InvoiceDraft, InvoiceLine, InvoiceQuery, Placement } from "@/lib/portal/types"

export type BuilderInvoiceStatus = "Draft" | "Issued" | "Paid" | "Overdue"

export type BuilderInvoiceLineView = {
  lineId: string
  timesheetId: string
  kind: string
  worker: string
  role: string
  date: string
  workDate: string
  time: string
  hoursOrQty: string
  unitAmount: string
  lineAmount: string
  label: string
  site: string
}

export type BuilderInvoiceView = {
  id: string
  week: string
  payWeek: string
  sites: string[]
  status: BuilderInvoiceStatus
  statusLabel: string
  queryWindowOpen: boolean
  draftNumber: string
  invoiceNumber: string
  issueDate: string
  dueDate: string
  subtotal: string
  gst: string
  total: string
  lines: BuilderInvoiceLineView[]
  queries: { id: string; note: string; status: string; lineId?: string; timesheetId?: string }[]
}

const PRIVATE_SNIPPETS = [
  "payRate",
  "payRateUsed",
  "rateSnapshot",
  "mobile",
  "address",
  "dateOfBirth",
  "tfn",
  "bankAccount",
  "superFund",
  "workerId",
]

export function invoiceDraftWindowOpen(draft: InvoiceDraft): boolean {
  return draft.status === "draft" || draft.status === "checked" || draft.status === "exported"
}

export function invoiceIsIssuedLike(draft: InvoiceDraft): boolean {
  return draft.status === "issued" || draft.status === "entered-in-xero" || draft.status === "paid"
}

export function invoiceIsLocked(draft: InvoiceDraft): boolean {
  if (draft.status === "void") return true
  if (!invoiceIsIssuedLike(draft)) return false
  return draft.locked !== false
}

export function mondaySendDate(payWeekEnd: string): string {
  return addDays(payWeekEnd, 5)
}

export function plannedDueFromMonday(payWeekEnd: string): string {
  return addDays(mondaySendDate(payWeekEnd), 14)
}

export function builderInvoiceStatus(draft: InvoiceDraft, today: string): BuilderInvoiceStatus {
  if (draft.status === "paid") return "Paid"
  if (invoiceIsIssuedLike(draft)) {
    if (draft.dueDate && draft.dueDate < today) return "Overdue"
    return "Issued"
  }
  return "Draft"
}

export function builderInvoiceStatusLabel(status: BuilderInvoiceStatus): string {
  if (status === "Draft") return "Draft (query window open)"
  return status
}

function isAllowance(line: InvoiceLine): boolean {
  return line.kind === "meal-allowance" || line.kind === "fares" || line.kind === "lafha" || line.kind === "vehicle"
}

function hoursOrQty(line: InvoiceLine): string {
  if (!isAllowance(line)) return formatBillHours(line.hoursBilled) + " hrs"
  if (line.kind === "lafha") return formatBillHours(line.hoursBilled) + " day"
  if (line.kind === "vehicle") return formatBillHours(line.hoursBilled) + " km"
  return "1"
}

function lineLabel(line: InvoiceLine): string {
  if (line.kind === "overtime-first") return "Overtime 175%"
  if (line.kind === "overtime-after") return "Overtime 225%"
  if (line.kind === "meal-penalty") return "Host-required meal-break penalty"
  if (line.kind === "meal-allowance") return "Meal allowance"
  if (line.kind === "crib") return "Missed crib break"
  if (line.kind === "fares") return "Fares"
  if (line.kind === "lafha") return "Living away from home"
  if (line.kind === "vehicle") return "Own vehicle"
  return "Ordinary hours"
}

function siteOf(line: InvoiceLine, placements: Placement[]): string {
  const placement = placements.find((row) => row.placementRef === line.placementRef)
  const site = (placement?.siteName || "").trim()
  const suburb = (placement?.suburb || "").trim()
  if (site && suburb && site !== suburb) return site + ", " + suburb
  return site || suburb || "Site"
}

export function toBuilderInvoiceView(
  draft: InvoiceDraft,
  placements: Placement[],
  queries: InvoiceQuery[],
  today: string,
): BuilderInvoiceView {
  const status = builderInvoiceStatus(draft, today)
  const issued = invoiceIsIssuedLike(draft)
  const lines = draft.lines.map((line) => ({
    lineId: line.lineId || line.timesheetId + ":" + (line.kind || "ordinary"),
    timesheetId: line.timesheetId,
    kind: line.kind || "ordinary",
    worker: workerShortName(line.workerName),
    role: line.role,
    date: formatAuNumericDate(line.workDate),
    workDate: line.workDate,
    time: line.start + "–" + line.finish,
    hoursOrQty: hoursOrQty(line),
    unitAmount: formatMoney(line.unitAmount),
    lineAmount: formatMoney(line.lineAmount),
    label: lineLabel(line),
    site: siteOf(line, placements),
  }))
  const sites = Array.from(new Set(lines.map((line) => line.site))).sort()
  return {
    id: draft.id,
    week: formatAuDate(draft.payWeekStart) + " to " + formatAuDate(draft.payWeekEnd),
    payWeek: draft.payWeek,
    sites,
    status,
    statusLabel: builderInvoiceStatusLabel(status),
    queryWindowOpen: invoiceDraftWindowOpen(draft),
    draftNumber: draft.draftNumber,
    invoiceNumber: issued && draft.xeroInvoiceNumber ? draft.xeroInvoiceNumber : draft.draftNumber,
    issueDate: issued && draft.issueDate ? formatAuNumericDate(draft.issueDate) : "Not issued yet",
    dueDate: issued ? formatAuNumericDate(draft.dueDate) : formatAuNumericDate(plannedDueFromMonday(draft.payWeekEnd)) + " (14 days from Monday send)",
    subtotal: formatMoney(draft.subtotal),
    gst: formatMoney(draft.gst),
    total: formatMoney(draft.total),
    lines,
    queries: queries
      .filter((row) => row.invoiceId === draft.id && row.builderId === draft.builderId)
      .map((row) => ({
        id: row.id,
        note: row.note,
        status: row.status,
        lineId: row.lineId,
        timesheetId: row.timesheetId,
      })),
  }
}

export function builderInvoiceViewLooksSafe(view: BuilderInvoiceView): boolean {
  const blob = JSON.stringify(view).toLowerCase()
  return PRIVATE_SNIPPETS.every((key) => !blob.includes(key.toLowerCase()))
}

export async function invoicesForBuilder(store: Store, builderId: string, today: string): Promise<BuilderInvoiceView[]> {
  if (!builderId) return []
  const [drafts, placements, queries] = await Promise.all([
    store.invoiceDrafts.all(),
    store.placements.forBuilder(builderId),
    store.invoiceQueries.forBuilder(builderId),
  ])
  return drafts
    .filter((draft) => draft.builderId === builderId && draft.status !== "void")
    .sort((left, right) => right.payWeekStart.localeCompare(left.payWeekStart) || left.draftNumber.localeCompare(right.draftNumber))
    .map((draft) => toBuilderInvoiceView(draft, placements, queries, today))
}

export async function invoiceForBuilder(
  store: Store,
  builderId: string,
  invoiceId: string,
  today: string,
): Promise<BuilderInvoiceView | null> {
  if (!builderId || !invoiceId) return null
  const draft = await store.invoiceDrafts.get(invoiceId)
  if (!draft || draft.builderId !== builderId || draft.status === "void") return null
  const [placements, queries] = await Promise.all([store.placements.forBuilder(builderId), store.invoiceQueries.forBuilder(builderId)])
  return toBuilderInvoiceView(draft, placements, queries, today)
}

export async function invoiceRecordForBuilder(store: Store, builderId: string, invoiceId: string): Promise<InvoiceDraft | null> {
  if (!builderId || !invoiceId) return null
  const draft = await store.invoiceDrafts.get(invoiceId)
  if (!draft || draft.builderId !== builderId || draft.status === "void") return null
  return draft
}

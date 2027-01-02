import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { AdminInvoiceIssueForm } from "@/components/portal/AdminInvoiceIssueForm"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { builderInvoiceStatus, invoiceIsIssuedLike, plannedDueFromMonday } from "@/lib/portal/builder-invoices"
import { isMock } from "@/lib/portal/config"
import { formatAuDate, formatSydneyDateTime, sydneyToday } from "@/lib/portal/dates"
import { formatHours } from "@/lib/portal/hours"
import { queriesForInvoice } from "@/lib/portal/invoice-lifecycle"
import { formatMoney } from "@/lib/portal/invoices"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Draft invoice" }
export const dynamic = "force-dynamic"

export default async function AdminInvoiceDetailPage({ params }: { params: Promise<{ id: string }> | { id: string } }) {
  await requireAdmin()
  const { id } = await Promise.resolve(params)
  const store = await getStore()
  const draft = await store.invoiceDrafts.get(id)
  if (!draft) notFound()
  const queries = await queriesForInvoice(store, draft.id)
  const issued = invoiceIsIssuedLike(draft)
  const status = draft.status === "void" ? "VOID" : builderInvoiceStatus(draft, sydneyToday())
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker={issued ? "Invoice" : "Draft invoice"}
        title={draft.builderName}
        text={"Pay week " + formatAuDate(draft.payWeekStart) + " to " + formatAuDate(draft.payWeekEnd) + ". Xero issues the final invoice."}
      />
      <p>
        <span className="portal-chip portal-chip-pending">{status === "Draft" ? "DRAFT" : status}</span>
      </p>
      <dl className="space-y-2 rounded-2xl border border-navy/10 bg-white p-3 text-sm">
        <div>
          <dt className="text-navy/70">Draft number</dt>
          <dd className="font-semibold">{draft.draftNumber}</dd>
        </div>
        {draft.xeroInvoiceNumber ? (
          <div>
            <dt className="text-navy/70">Xero invoice number</dt>
            <dd className="font-semibold">{draft.xeroInvoiceNumber}</dd>
          </div>
        ) : null}
        <div>
          <dt className="text-navy/70">{issued ? "Issue date" : "Draft date"}</dt>
          <dd className="font-semibold">
            {issued && draft.issueDate ? formatAuDate(draft.issueDate) : formatAuDate(draft.invoiceDate) + " (Thursday)"}
          </dd>
        </div>
        <div>
          <dt className="text-navy/70">Due date</dt>
          <dd className="font-semibold">
            {issued ? formatAuDate(draft.dueDate) + " (14 days)" : formatAuDate(plannedDueFromMonday(draft.payWeekEnd)) + " (14 days from Monday send)"}
          </dd>
        </div>
        {draft.paidOn ? (
          <div>
            <dt className="text-navy/70">Paid</dt>
            <dd className="font-semibold">{formatAuDate(draft.paidOn)}</dd>
          </div>
        ) : null}
        <div>
          <dt className="text-navy/70">Created</dt>
          <dd className="font-semibold">
            {draft.createdByName} · {formatSydneyDateTime(draft.createdAt)}
          </dd>
        </div>
        <div>
          <dt className="text-navy/70">Builder reply</dt>
          <dd className="font-semibold">{draft.builderReplyStatus}</dd>
        </div>
      </dl>
      <ul className="space-y-2">
        {draft.lines.map((line) => (
          <li key={line.lineId || line.timesheetId + (line.kind || "")} className="rounded-2xl bg-white px-3 py-3 text-sm">
            <p className="font-semibold">
              {line.workerName} · {formatAuDate(line.workDate)}
              {line.kind && line.kind !== "ordinary" ? " · " + line.description.split(", ").slice(-1)[0] : ""}
            </p>
            <p className="text-navy/80">
              {line.kind === "meal-allowance" || line.kind === "fares" || line.kind === "lafha" || line.kind === "vehicle"
                ? line.description
                : line.start +
                  "–" +
                  line.finish +
                  " · " +
                  formatHours(line.hoursBilled) +
                  (line.kind === "ordinary" || !line.kind ? " hrs billed" : " hrs") +
                  (line.minimumApplied ? " (4-hr minimum)" : "")}
            </p>
            <p className="font-semibold">
              {formatMoney(line.unitAmount)} × {line.kind === "meal-allowance" || line.kind === "fares" ? "1" : formatHours(line.hoursBilled)} = {formatMoney(line.lineAmount)} ex GST
            </p>
            {line.flags.length ? <p className="mt-1 text-xs text-navy/70">{line.flags.join(" · ")}</p> : null}
          </li>
        ))}
      </ul>
      <section className="rounded-2xl border border-navy/10 bg-white p-3 text-sm">
        <p>Subtotal ex GST: {formatMoney(draft.subtotal)}</p>
        <p>GST 10% (GST on Income): {formatMoney(draft.gst)}</p>
        <p className="font-semibold">Total incl GST: {formatMoney(draft.total)}</p>
      </section>
      {draft.status !== "void" ? <AdminInvoiceIssueForm draft={draft} queries={queries} /> : null}
      <a className="pill pill-line-dark w-full" href={"/api/portal/admin/invoices/" + draft.id + "/pdf"}>
        Download PDF
      </a>
      {draft.status !== "void" ? (
        <a className="pill pill-line-dark w-full" href={"/api/portal/admin/invoices/" + draft.id + "/csv"}>
          Download Xero invoice CSV
        </a>
      ) : (
        <p className="text-sm font-semibold">
          Voided {draft.voidedAt ? formatSydneyDateTime(draft.voidedAt) : ""}
          {draft.voidReason ? ". " + draft.voidReason : ""}
        </p>
      )}
      <Link href="/portal/admin/invoices" className="pill pill-line-dark w-full">
        Back to draft invoices
      </Link>
    </div>
  )
}

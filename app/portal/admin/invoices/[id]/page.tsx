import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { formatAuDate, formatSydneyDateTime } from "@/lib/portal/dates"
import { formatHours } from "@/lib/portal/hours"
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
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Draft invoice"
        title={draft.builderName}
        text={"Pay week " + formatAuDate(draft.payWeekStart) + " to " + formatAuDate(draft.payWeekEnd) + ". Xero issues the final invoice."}
      />
      <p>
        <span className="portal-chip portal-chip-pending">{draft.status === "void" ? "VOID" : "DRAFT"}</span>
      </p>
      <dl className="space-y-2 rounded-2xl border border-navy/10 bg-white p-3 text-sm">
        <div>
          <dt className="text-navy/70">Draft number</dt>
          <dd className="font-semibold">{draft.draftNumber}</dd>
        </div>
        <div>
          <dt className="text-navy/70">Invoice date</dt>
          <dd className="font-semibold">{formatAuDate(draft.invoiceDate)} (Thursday)</dd>
        </div>
        <div>
          <dt className="text-navy/70">Due date</dt>
          <dd className="font-semibold">{formatAuDate(draft.dueDate)} (14 days)</dd>
        </div>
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
                : line.start + "–" + line.finish + " · " + formatHours(line.hoursWorked) + " hrs worked" +
                  (line.hoursBilled !== line.hoursWorked
                    ? " → " + formatHours(line.hoursBilled) + " hrs billed" + (line.minimumApplied ? " (4-hr minimum)" : " (30-min increment)")
                    : " · " + formatHours(line.hoursBilled) + " hrs billed")}
            </p>
            <p className="font-semibold">
              {formatMoney(line.unitAmount)} × {formatHours(line.hoursBilled)} = {formatMoney(line.lineAmount)} ex GST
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
      <a className="pill pill-line-dark w-full" href={"/api/portal/admin/invoices/" + draft.id + "/pdf"}>
        Download PDF
      </a>
      {draft.status !== "void" ? (
        <a className="pill pill-teal w-full" href={"/api/portal/admin/invoices/" + draft.id + "/csv"}>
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

import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { BuilderInvoiceQueryForm } from "@/components/portal/BuilderInvoiceQueryForm"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { invoiceForBuilder } from "@/lib/portal/builder-invoices"
import { isMock } from "@/lib/portal/config"
import { sydneyToday } from "@/lib/portal/dates"
import { requireBuilder } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Invoice" }
export const dynamic = "force-dynamic"

export default async function BuilderInvoiceDetailPage({ params }: { params: Promise<{ id: string }> | { id: string } }) {
  const current = await requireBuilder()
  const { id } = await Promise.resolve(params)
  const invoice = await invoiceForBuilder(await getStore(), current.account.builderId, id, sydneyToday())
  if (!invoice) notFound()
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading kicker="Invoice" title={invoice.week} text={invoice.statusLabel + ". " + invoice.sites.join(" · ")} />
      <section className="portal-panel space-y-2" data-testid="builder-invoice-detail">
        <p className="text-sm">Invoice number: {invoice.invoiceNumber}</p>
        <p className="text-sm">Issue date: {invoice.issueDate}</p>
        <p className="text-sm">Due date: {invoice.dueDate}</p>
        <p className="text-sm">
          {invoice.subtotal} ex GST · {invoice.gst} GST · {invoice.total} incl GST
        </p>
      </section>
      <ul className="space-y-3" data-testid="builder-invoice-lines">
        {invoice.lines.map((line) => (
          <li key={line.lineId} className="portal-panel space-y-1">
            <p className="text-sm font-semibold">
              {line.worker} · {line.label}
            </p>
            <p className="text-sm">
              {line.date} · {line.time}
            </p>
            <p className="text-sm">
              Hours / Qty: {line.hoursOrQty} · {line.unitAmount} · {line.lineAmount} ex GST
            </p>
            <p className="text-sm text-navy/70">{line.site}</p>
            {invoice.queryWindowOpen ? (
              <BuilderInvoiceQueryForm invoiceId={invoice.id} lineId={line.lineId} timesheetId={line.timesheetId} label="What doesn't look right?" />
            ) : null}
          </li>
        ))}
      </ul>
      {invoice.queries.length ? (
        <section className="portal-panel space-y-2" data-testid="builder-invoice-queries">
          <p className="text-sm font-semibold">Your hours checks</p>
          {invoice.queries.map((query) => (
            <p key={query.id} className="text-sm">
              {query.note} · {query.status === "open" ? "Open" : "Resolved"}
            </p>
          ))}
        </section>
      ) : null}
      <a className="pill pill-teal w-full" href={"/api/portal/builder/invoices/" + invoice.id + "/pdf"}>
        Download PDF
      </a>
      <p className="text-xs text-navy/70">Save or print. Final invoice comes from Xero on Monday.</p>
      <p className="text-sm">
        <Link href="/portal/builder/invoices" className="inline-flex min-h-11 items-center font-semibold text-teal-600 underline">
          Back to invoices
        </Link>
      </p>
    </div>
  )
}

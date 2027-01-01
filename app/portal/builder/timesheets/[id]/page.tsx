import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { BuilderInvoiceQueryForm } from "@/components/portal/BuilderInvoiceQueryForm"
import { invoiceDraftWindowOpen } from "@/lib/portal/builder-invoices"
import { timesheetForBuilder } from "@/lib/portal/builder-timesheets"
import { isMock } from "@/lib/portal/config"
import { formatSydneyDateTime } from "@/lib/portal/dates"
import { openInvoiceForTimesheet } from "@/lib/portal/invoice-lifecycle"
import { requireBuilder } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Timesheet" }
export const dynamic = "force-dynamic"

export default async function BuilderTimesheetDetailPage({ params }: { params: Promise<{ id: string }> | { id: string } }) {
  const current = await requireBuilder()
  const { id } = await Promise.resolve(params)
  const store = await getStore()
  const sheet = await timesheetForBuilder(store, current.account.builderId, id)
  if (!sheet) notFound()
  const invoice = await openInvoiceForTimesheet(store, current.account.builderId, id)
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading kicker="Timesheet" title={sheet.worker} text={sheet.date + " · " + sheet.site} />
      <section className="portal-panel space-y-2" data-testid="builder-timesheet-detail">
        <p className="text-sm">
          {sheet.start}–{sheet.finish} · {sheet.hours} hrs
        </p>
        <p className="text-sm">Break: {sheet.breakLabel}</p>
        <p className="text-sm">Overtime: {sheet.overtimeHours} hrs</p>
        {sheet.allowances.length ? <p className="text-sm">Allowances: {sheet.allowances.join(" · ")}</p> : <p className="text-sm">Allowances: none</p>}
        <p className="text-sm">Status: {sheet.statusLabel}</p>
        {sheet.supervisorName ? <p className="text-sm">Supervisor: {sheet.supervisorName}</p> : null}
        {sheet.signedAt ? <p className="text-sm">Signed: {formatSydneyDateTime(sheet.signedAt)}</p> : null}
        {sheet.signaturePng ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sheet.signaturePng}
            alt={"Signature of " + (sheet.supervisorName || "the supervisor")}
            className="mt-2 h-16 w-full rounded-md bg-[#0b1a2e] object-contain"
            data-testid="builder-signature"
          />
        ) : (
          <p className="text-sm">No supervisor signature yet.</p>
        )}
      </section>
      {invoice && invoiceDraftWindowOpen(invoice) ? (
        <BuilderInvoiceQueryForm invoiceId={invoice.id} timesheetId={sheet.id} label="Query hours on this timesheet" />
      ) : null}
      <p className="text-sm">
        <Link href="/portal/builder/timesheets" className="inline-flex min-h-11 items-center font-semibold text-teal-600 underline">
          Back to this week
        </Link>
      </p>
    </div>
  )
}

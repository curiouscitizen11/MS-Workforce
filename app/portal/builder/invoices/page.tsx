import type { Metadata } from "next"
import Link from "next/link"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { invoicesForBuilder } from "@/lib/portal/builder-invoices"
import { isMock } from "@/lib/portal/config"
import { sydneyToday } from "@/lib/portal/dates"
import { requireBuilder } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Invoices" }
export const dynamic = "force-dynamic"

export default async function BuilderInvoicesPage() {
  const current = await requireBuilder()
  const store = await getStore()
  const builder = await store.builders.get(current.account.builderId)
  if (!builder || current.account.status !== "Active") {
    return (
      <div className="space-y-4">
        <Heading kicker="Builder" title="Login not linked" text="This login is not linked to a builder. Contact MS Workforce." />
      </div>
    )
  }
  const invoices = await invoicesForBuilder(store, current.account.builderId, sydneyToday())
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Builder"
        title="Invoices"
        text="Weekly invoices for your company only. Drafts stay open for an hours check until the Monday send from Xero."
      />
      {invoices.length ? (
        <ul className="space-y-3" data-testid="builder-invoices">
          {invoices.map((invoice) => (
            <li key={invoice.id}>
              <Link href={"/portal/builder/invoices/" + invoice.id} className="portal-panel block min-h-12 space-y-1">
                <p className="text-sm font-semibold">{invoice.week}</p>
                <p className="text-sm">{invoice.statusLabel}</p>
                <p className="text-sm text-navy/70">{invoice.sites.join(" · ") || "Site"}</p>
                <p className="text-sm">
                  {invoice.subtotal} ex GST · {invoice.gst} GST · {invoice.total} incl GST
                </p>
                <p className="text-sm text-navy/70">
                  Issue {invoice.issueDate} · Due {invoice.dueDate}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-navy/70">No invoices yet.</p>
      )}
      <p className="text-sm">
        <Link href="/portal/builder" className="inline-flex min-h-11 items-center font-semibold text-teal-600 underline">
          Back to your placements
        </Link>
      </p>
    </div>
  )
}

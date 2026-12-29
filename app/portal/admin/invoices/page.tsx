import type { Metadata } from "next"
import { DraftInvoicesAdmin } from "@/components/portal/DraftInvoicesAdmin"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { eligibleInvoiceSheets } from "@/lib/portal/invoice-admin"
import { payRunWeek } from "@/lib/portal/pay"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Draft invoices" }
export const dynamic = "force-dynamic"

export default async function AdminInvoicesPage({ searchParams }: { searchParams: { week?: string | string[] } }) {
  await requireAdmin()
  const query = await Promise.resolve(searchParams)
  const requested = typeof query.week === "string" ? query.week : Array.isArray(query.week) ? query.week[0] : ""
  const week = payRunWeek(new Date())
  const payWeek = requested || week.label
  const store = await getStore()
  const [drafts, eligible] = await Promise.all([store.invoiceDrafts.all(), eligibleInvoiceSheets(store, payWeek)])
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Admin"
        title="Draft invoices"
        text="Group approved hours by builder and pay week. This tool prepares DRAFT invoices only. Xero issues the final invoice."
      />
      <DraftInvoicesAdmin payWeek={payWeek} drafts={drafts.filter((draft) => draft.payWeek === payWeek)} eligibleCount={eligible.length} />
    </div>
  )
}

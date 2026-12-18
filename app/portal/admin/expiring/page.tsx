import type { Metadata } from "next"
import { ExpiringList } from "@/components/portal/ExpiringList"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { sydneyToday } from "@/lib/portal/dates"
import { expiryFilter, expiringCredentials, filterExpiring } from "@/lib/portal/expiring"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Expiring soon" }

export default async function ExpiringSoonPage({ searchParams }: { searchParams: { filter?: string } }) {
  await requireAdmin()
  const query = await Promise.resolve(searchParams)
  const filter = expiryFilter(query.filter)
  const today = sydneyToday()
  const workers = (await (await getStore()).workers.all()).filter((worker) => worker.role === "worker")
  const rows = filterExpiring(expiringCredentials(workers, today), filter)
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Admin"
        title="Expiring soon"
        text="Tickets, visas and the induction refresh that expire in the next 60 days, or that have already expired."
      />
      <ExpiringList rows={rows} filter={filter} />
    </div>
  )
}

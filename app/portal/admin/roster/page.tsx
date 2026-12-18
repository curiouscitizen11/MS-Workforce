import type { Metadata } from "next"
import { RosterBoard } from "@/components/portal/RosterBoard"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { sydneyToday } from "@/lib/portal/dates"
import { buildRoster, rosterWeek } from "@/lib/portal/roster"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"
import { loadVisaNotes } from "@/lib/portal/visa-notes"

export const metadata: Metadata = { title: "Roster" }

export default async function AdminRosterPage({ searchParams }: { searchParams: { week?: string } }) {
  await requireAdmin()
  const query = await Promise.resolve(searchParams)
  const requested = typeof query.week === "string" ? query.week : undefined
  const store = await getStore()
  const today = sydneyToday()
  const week = rosterWeek(today, requested)
  const [allWorkers, offers] = await Promise.all([store.workers.all(), store.offers.all()])
  const workers = allWorkers.filter((worker) => worker.role === "worker")
  const notes = await loadVisaNotes(workers)
  const board = buildRoster({
    workers,
    offers,
    monday: week.monday,
    today,
    notes: notes.size ? notes : undefined,
  })
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading kicker="Admin" title="Roster" text="Accepted shifts, Monday to Sunday, in Sydney time." />
      <RosterBoard label={board.label} monday={board.monday} current={board.current} rows={board.rows} />
    </div>
  )
}

import type { Metadata } from "next"
import Link from "next/link"
import { MissedTimesheetForm } from "@/components/portal/MissedTimesheetForm"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Missed timesheet" }
export const dynamic = "force-dynamic"

export default async function MissedTimesheetPage() {
  await requireAdmin()
  const store = await getStore()
  const [workers, placements] = await Promise.all([store.workers.all(), store.placements.all()])
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Hours"
        title="Missed timesheet"
        text="Admin fallback for a worker or placement, including after the worker's 7-day window."
      />
      <p className="text-sm">
        <Link href="/portal/admin/timesheets" className="inline-flex min-h-11 items-center font-semibold text-teal-600 underline">
          Back to Hours
        </Link>
      </p>
      <MissedTimesheetForm
        workers={workers.filter((worker) => worker.role === "worker").map((worker) => ({ id: worker.id, name: worker.name }))}
        placements={placements}
      />
    </div>
  )
}

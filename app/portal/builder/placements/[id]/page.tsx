import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { placementForBuilder } from "@/lib/portal/builder-portal"
import { isMock } from "@/lib/portal/config"
import { sydneyToday } from "@/lib/portal/dates"
import { requireBuilder } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Placement" }
export const dynamic = "force-dynamic"

export default async function BuilderPlacementPage({ params }: { params: Promise<{ id: string }> | { id: string } }) {
  const current = await requireBuilder()
  const { id } = await Promise.resolve(params)
  const placement = await placementForBuilder(await getStore(), current.account.builderId, id, sydneyToday())
  if (!placement) notFound()
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading kicker="Placement" title={placement.workers.join(", ")} text={placement.role} />
      <section className="portal-panel space-y-2">
        <p className="text-sm">
          <span className="text-navy/70">Site </span>
          {placement.site}
        </p>
        <p className="text-sm">
          <span className="text-navy/70">Start </span>
          {placement.startDate}
        </p>
        <p className="text-sm">
          <span className="text-navy/70">Status </span>
          {placement.status}
        </p>
        <p className="text-sm">
          <span className="text-navy/70">Placement </span>
          {placement.placementRef}
        </p>
      </section>
      <p className="text-sm">
        <Link href="/portal/builder" className="inline-flex min-h-11 items-center font-semibold text-teal-600 underline">
          Back to your placements
        </Link>
      </p>
    </div>
  )
}

import type { Metadata } from "next"
import Link from "next/link"
import { RateCardsAdmin } from "@/components/portal/RateCardsAdmin"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Rate cards" }
export const dynamic = "force-dynamic"

export default async function AdminRateCardsPage() {
  await requireAdmin()
  const store = await getStore()
  const [builders, placements, rateCards, workers] = await Promise.all([
    store.builders.all(),
    store.placements.all(),
    store.rateCards.all(),
    store.workers.all(),
  ])
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Admin"
        title="Rate cards"
        text="Numeric pay and charge rates for placements, builders and workers. Figures stay on this admin screen."
      />
      <p className="text-sm">
        <Link href="/portal/admin/rates" className="inline-flex min-h-11 items-center font-semibold text-teal-600 underline">
          Open the charge rate calculator
        </Link>
      </p>
      <RateCardsAdmin
        builders={builders}
        placements={placements}
        rateCards={rateCards}
        workers={workers.filter((worker) => worker.role === "worker").map((worker) => ({ id: worker.id, name: worker.name }))}
      />
    </div>
  )
}

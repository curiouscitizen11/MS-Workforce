import type { Metadata } from "next"
import Link from "next/link"
import { RateCalculator } from "@/components/portal/RateCalculator"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { EXAMPLE_RATE_BANNER } from "@/lib/portal/rate-calculator"
import { loadAdminRateConfig } from "@/lib/portal/rate-config"
import { requireAdmin } from "@/lib/portal/session"

export const metadata: Metadata = { title: "Charge rate calculator" }
export const dynamic = "force-dynamic"

export default async function AdminRatesPage() {
  await requireAdmin()
  const loaded = loadAdminRateConfig()
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Admin"
        title="Charge rate calculator"
        text="Work out a builder charge rate from pay, on-costs and overheads. Figures stay on this admin screen."
      />
      {loaded.source === "example" ? (
        <p className="portal-banner" role="status">
          {loaded.invalid
            ? "ADMIN_RATE_CONFIG_JSON is not valid JSON. " + EXAMPLE_RATE_BANNER
            : EXAMPLE_RATE_BANNER}
        </p>
      ) : null}
      <p className="text-sm">
        <Link href="/portal/admin/rate-cards" className="inline-flex min-h-11 items-center font-semibold text-teal-600 underline">
          Open rate cards
        </Link>
      </p>
      <RateCalculator config={loaded.config} />
    </div>
  )
}

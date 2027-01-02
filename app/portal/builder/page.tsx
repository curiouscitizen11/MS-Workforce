import type { Metadata } from "next"
import Link from "next/link"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { loadBuilderHome } from "@/lib/portal/builder-portal"
import { isMock } from "@/lib/portal/config"
import { sydneyToday } from "@/lib/portal/dates"
import { requireBuilder } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Your placements" }
export const dynamic = "force-dynamic"

export default async function BuilderHomePage() {
  const current = await requireBuilder()
  const home = await loadBuilderHome(await getStore(), current.account, sydneyToday())
  if (!home) {
    return (
      <div className="space-y-4">
        <Heading kicker="Builder" title="Login not linked" text="This login is not linked to a builder. Contact MS Workforce." />
      </div>
    )
  }
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Builder"
        title={home.builder.name}
        text="Active placements for your sites. Worker names show the first name and last initial only."
      />
      <p>
        <Link href="/portal/builder/timesheets" className="pill pill-teal w-full">
          Signed timesheets
        </Link>
      </p>
      <p>
        <Link href="/portal/builder/invoices" className="pill pill-line-dark w-full">
          Invoices
        </Link>
      </p>
      {home.placements.length ? (
        <ul className="space-y-3">
          {home.placements.map((placement) => (
            <li key={placement.id}>
              <Link href={"/portal/builder/placements/" + placement.id} className="portal-panel block min-h-12 space-y-1">
                <p className="text-sm font-semibold">{placement.workers.join(", ")}</p>
                <p className="text-sm">{placement.role}</p>
                <p className="text-sm text-navy/70">{placement.site}</p>
                <p className="text-sm text-navy/70">Start {placement.startDate}</p>
                <p className="text-sm">{placement.status}</p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-navy/70">No active placements yet.</p>
      )}
    </div>
  )
}

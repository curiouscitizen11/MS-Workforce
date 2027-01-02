import type { Metadata } from "next"
import Link from "next/link"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { builderWeekSites, timesheetsForBuilder } from "@/lib/portal/builder-timesheets"
import { isMock } from "@/lib/portal/config"
import { formatAuDate } from "@/lib/portal/dates"
import { payRunWeek, weekContaining } from "@/lib/portal/pay"
import { requireBuilder } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Signed timesheets" }
export const dynamic = "force-dynamic"

function first(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : Array.isArray(value) ? value[0] || "" : ""
}

export default async function BuilderTimesheetsPage({
  searchParams,
}: {
  searchParams: { week?: string | string[]; site?: string | string[] }
}) {
  const current = await requireBuilder()
  const query = await Promise.resolve(searchParams)
  const week = first(query.week)
  const site = first(query.site)
  const store = await getStore()
  const builder = await store.builders.get(current.account.builderId)
  if (!builder || current.account.status !== "Active") {
    return (
      <div className="space-y-4">
        <Heading kicker="Builder" title="Login not linked" text="This login is not linked to a builder. Contact MS Workforce." />
      </div>
    )
  }
  const rows = await timesheetsForBuilder(store, current.account.builderId, week || undefined, site || undefined)
  const sites = week ? await builderWeekSites(store, current.account.builderId, week) : Array.from(new Set(rows.map((row) => row.site))).sort()
  const parsed = week ? weekContaining(week.split(" to ")[0] || week) : payRunWeek(new Date())
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Builder"
        title="Signed timesheets"
        text={
          (week ? "Pay week " + formatAuDate(parsed.start) + " to " + formatAuDate(parsed.end) + ". " : "Each week's timesheets for your sites. ") +
          "Worker names show the first name and last initial only."
        }
      />
      <form className="space-y-3" method="get" action="/portal/builder/timesheets">
        <label className="block text-sm font-semibold" htmlFor="builder-week">
          Pay week
          <input id="builder-week" name="week" className="portal-field mt-2 w-full px-3" defaultValue={week} placeholder="2026-12-31 to 2027-01-06" />
          <span className="mt-1 block text-xs font-normal text-navy/70">Thursday to Wednesday. Leave blank for all weeks.</span>
        </label>
        <label className="block text-sm font-semibold" htmlFor="builder-site">
          Site
          <select id="builder-site" name="site" className="portal-field mt-2 w-full px-3" defaultValue={site}>
            <option value="">All sites</option>
            {sites.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <button className="pill pill-line-dark w-full">Show this week</button>
      </form>
      <p className="text-sm text-navy/70">Print this page for a paper copy of the week view for the selected site.</p>
      {rows.length ? (
        <ul className="space-y-3" data-testid="builder-timesheets">
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={"/portal/builder/timesheets/" + row.id} className="portal-panel block min-h-12 space-y-1">
                <p className="text-sm font-semibold">
                  {row.worker} · {row.date}
                </p>
                <p className="text-sm">
                  {row.start}–{row.finish} · {row.hours} hrs
                  {row.overtimeHours !== "0.0" ? " · Overtime " + row.overtimeHours + " hrs" : ""}
                </p>
                <p className="text-sm text-navy/70">{row.breakLabel}</p>
                <p className="text-sm">{row.statusLabel}</p>
                <p className="text-sm text-navy/70">{row.site}</p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-navy/70">No timesheets for this filter.</p>
      )}
      <p className="text-sm">
        <Link href="/portal/builder" className="inline-flex min-h-11 items-center font-semibold text-teal-600 underline">
          Back to your placements
        </Link>
      </p>
    </div>
  )
}

import type { Metadata } from "next"
import { ReportsAdmin } from "@/components/portal/ReportsAdmin"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { buildMarginReport, rangeForDates, rangeForMonth, rangeForPayWeek } from "@/lib/portal/margin-report"
import { payRunWeek } from "@/lib/portal/pay"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Margin and hours" }
export const dynamic = "force-dynamic"

function first(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : Array.isArray(value) ? value[0] || "" : ""
}

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: { week?: string | string[]; month?: string | string[]; from?: string | string[]; to?: string | string[] }
}) {
  await requireAdmin()
  const query = await Promise.resolve(searchParams)
  const week = payRunWeek(new Date())
  const payWeek = first(query.week) || week.label
  const month = first(query.month)
  const from = first(query.from)
  const to = first(query.to)
  const range = from && to ? rangeForDates(from, to) : month ? rangeForMonth(month) : rangeForPayWeek(payWeek)
  const store = await getStore()
  const [sheets, placements, builders] = await Promise.all([store.timesheets.all(), store.placements.all(), store.builders.all()])
  const built = range ? buildMarginReport(sheets, placements, builders, range) : { error: "Choose a pay week, month or date range." }
  const report = built && !("error" in built) ? built : null
  const error = built && "error" in built ? built.error : range ? "" : "Choose a pay week, month or date range."
  return (
    <div className="portal-admin-billing space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Admin"
        title="Margin and hours"
        text="Hours, worker cost, charge and direct margin for approved timesheets. Overheads are not deducted."
      />
      <ReportsAdmin payWeek={payWeek} month={month} from={from} to={to} report={report} error={error} />
    </div>
  )
}

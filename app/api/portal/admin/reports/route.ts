import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { buildMarginReport, rangeForDates, rangeForMonth, rangeForPayWeek } from "@/lib/portal/margin-report"
import { payRunWeek } from "@/lib/portal/pay"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const url = new URL(request.url)
  const week = url.searchParams.get("week") || payRunWeek(new Date()).label
  const month = url.searchParams.get("month") || ""
  const from = url.searchParams.get("from") || ""
  const to = url.searchParams.get("to") || ""
  const range = from && to ? rangeForDates(from, to) : month ? rangeForMonth(month) : rangeForPayWeek(week)
  if (!range) return NextResponse.json({ error: "Choose a pay week, month or date range." }, { status: 400 })
  const store = await getStore()
  const [sheets, placements, builders] = await Promise.all([store.timesheets.all(), store.placements.all(), store.builders.all()])
  const report = buildMarginReport(sheets, placements, builders, range)
  if ("error" in report) return NextResponse.json({ error: report.error }, { status: 400 })
  return NextResponse.json({ report })
}

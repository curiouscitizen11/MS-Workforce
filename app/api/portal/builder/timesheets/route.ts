import { NextResponse } from "next/server"
import { requireBuilderApi } from "@/lib/portal/builder-api"
import { timesheetsForBuilder } from "@/lib/portal/builder-timesheets"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const auth = await requireBuilderApi()
  if (!auth.ok) return auth.response
  const url = new URL(request.url)
  const week = url.searchParams.get("week") || undefined
  const site = url.searchParams.get("site") || undefined
  const timesheets = await timesheetsForBuilder(await getStore(), auth.current.account.builderId, week, site)
  return NextResponse.json({ timesheets })
}

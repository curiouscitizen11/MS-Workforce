import { NextResponse } from "next/server"
import { requireBuilderApi } from "@/lib/portal/builder-api"
import { invoicesForBuilder } from "@/lib/portal/builder-invoices"
import { sydneyToday } from "@/lib/portal/dates"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET() {
  const auth = await requireBuilderApi()
  if (!auth.ok) return auth.response
  const invoices = await invoicesForBuilder(await getStore(), auth.current.account.builderId, sydneyToday())
  return NextResponse.json({ invoices })
}

import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { saveRateCard } from "@/lib/portal/rate-admin"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET() {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const store = await getStore()
  const [rateCards, builders, placements] = await Promise.all([
    store.rateCards.all(),
    store.builders.all(),
    store.placements.all(),
  ])
  return NextResponse.json({ rateCards, builders, placements })
}

export async function POST(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: "Send the rate card as JSON." }, { status: 400 })
  const result = await saveRateCard(await getStore(), body)
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ rateCard: result.card })
}

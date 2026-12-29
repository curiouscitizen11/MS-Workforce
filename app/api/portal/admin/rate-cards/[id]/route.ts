import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { saveRateCard } from "@/lib/portal/rate-admin"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const card = await (await getStore()).rateCards.get(id)
  if (!card) return NextResponse.json({ error: "That rate card was not found." }, { status: 404 })
  return NextResponse.json({ rateCard: card })
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const existing = await (await getStore()).rateCards.get(id)
  if (!existing) return NextResponse.json({ error: "That rate card was not found." }, { status: 404 })
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: "Send the rate card as JSON." }, { status: 400 })
  const result = await saveRateCard(await getStore(), { ...existing, ...body, id })
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ rateCard: result.card })
}

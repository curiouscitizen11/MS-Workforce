import { NextResponse } from "next/server"
import { requireBuilderApi } from "@/lib/portal/builder-api"
import { placementForBuilder } from "@/lib/portal/builder-portal"
import { sydneyToday } from "@/lib/portal/dates"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireBuilderApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const placement = await placementForBuilder(await getStore(), auth.current.account.builderId, id, sydneyToday())
  if (!placement) return NextResponse.json({ error: "Placement not found." }, { status: 404 })
  return NextResponse.json({ placement })
}

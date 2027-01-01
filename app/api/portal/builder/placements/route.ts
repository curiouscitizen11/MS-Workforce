import { NextResponse } from "next/server"
import { requireBuilderApi } from "@/lib/portal/builder-api"
import { activePlacementsForBuilder } from "@/lib/portal/builder-portal"
import { sydneyToday } from "@/lib/portal/dates"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET() {
  const auth = await requireBuilderApi()
  if (!auth.ok) return auth.response
  const placements = await activePlacementsForBuilder(await getStore(), auth.current.account.builderId, sydneyToday())
  return NextResponse.json({
    builder: { id: auth.current.builder.id, name: auth.current.builder.name },
    placements,
  })
}

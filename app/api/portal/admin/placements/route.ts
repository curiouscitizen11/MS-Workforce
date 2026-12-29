import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { savePlacement } from "@/lib/portal/rate-admin"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET() {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const placements = await (await getStore()).placements.all()
  return NextResponse.json({ placements })
}

export async function POST(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: "Send the placement as JSON." }, { status: 400 })
  const result = await savePlacement(await getStore(), {
    id: typeof body.id === "string" ? body.id : undefined,
    placementRef: String(body.placementRef || ""),
    builderId: String(body.builderId || ""),
    role: String(body.role || ""),
    siteName: typeof body.siteName === "string" ? body.siteName : undefined,
    suburb: typeof body.suburb === "string" ? body.suburb : undefined,
    startDate: typeof body.startDate === "string" ? body.startDate : undefined,
    endDate: typeof body.endDate === "string" ? body.endDate : undefined,
    rateToClientText: typeof body.rateToClientText === "string" ? body.rateToClientText : undefined,
    rateToWorkerText: typeof body.rateToWorkerText === "string" ? body.rateToWorkerText : undefined,
  })
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ placement: result.placement })
}

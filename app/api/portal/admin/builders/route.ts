import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { saveBuilder } from "@/lib/portal/rate-admin"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET() {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const builders = await (await getStore()).builders.all()
  return NextResponse.json({ builders })
}

export async function POST(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as { id?: string; name?: string; notes?: string } | null
  if (!body) return NextResponse.json({ error: "Send the builder as JSON." }, { status: 400 })
  const result = await saveBuilder(await getStore(), { id: body.id, name: body.name || "", notes: body.notes })
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ builder: result.builder })
}

import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { saveClientSettings } from "@/lib/portal/rate-admin"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET() {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const builders = await (await getStore()).builders.all()
  return NextResponse.json({
    builders: builders.map((builder) => ({
      id: builder.id,
      name: builder.name,
      breakRule: builder.breakRule === "auto30at8" ? "auto30at8" : "none",
      billFares: Boolean(builder.billFares),
    })),
  })
}

export async function POST(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as { id?: string; breakRule?: string; billFares?: boolean } | null
  if (!body?.id) return NextResponse.json({ error: "Choose a builder." }, { status: 400 })
  const result = await saveClientSettings(await getStore(), { id: body.id, breakRule: body.breakRule, billFares: body.billFares })
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ builder: result.builder })
}

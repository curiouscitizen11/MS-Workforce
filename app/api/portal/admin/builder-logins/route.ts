import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { createBuilderLogin, listBuilderLogins } from "@/lib/portal/builder-auth"
import { createNotify } from "@/lib/portal/notify"
import { portalMode } from "@/lib/portal/config"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET() {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const store = await getStore()
  const [logins, builders] = await Promise.all([listBuilderLogins(store), store.builders.all()])
  return NextResponse.json({ logins, builders })
}

export async function POST(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as { builderId?: string; name?: string; email?: string } | null
  if (!body) return NextResponse.json({ error: "Send the builder login as JSON." }, { status: 400 })
  const store = await getStore()
  const mode = portalMode()
  const result = await createBuilderLogin(
    { store, now: new Date(), mode, notify: createNotify(store, mode) },
    auth.current.worker.id,
    { builderId: body.builderId || "", name: body.name || "", email: body.email || "" },
  )
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ login: result.account })
}

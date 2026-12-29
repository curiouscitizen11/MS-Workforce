import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { portalMode } from "@/lib/portal/config"
import { createNotify } from "@/lib/portal/notify"
import { recordSiteContactReply } from "@/lib/portal/services"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = (await request.json().catch(() => null)) as { status?: string; note?: string } | null
  if (!body) return NextResponse.json({ error: "Send the site-contact reply as JSON." }, { status: 400 })
  const store = await getStore()
  const mode = portalMode()
  const result = await recordSiteContactReply(
    { store, now: new Date(), mode, notify: createNotify(store, mode) },
    auth.current.worker.id,
    id,
    { status: body.status || "", note: body.note },
  )
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ ok: true, id: result.id })
}

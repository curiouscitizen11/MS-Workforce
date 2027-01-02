import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { setBuilderLoginStatus } from "@/lib/portal/builder-auth"
import { portalMode } from "@/lib/portal/config"
import { createNotify } from "@/lib/portal/notify"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = (await request.json().catch(() => null)) as { status?: string } | null
  const status = body?.status === "Active" ? "Active" : body?.status === "Disabled" ? "Disabled" : null
  if (!status) return NextResponse.json({ error: "Choose Active or Disabled." }, { status: 400 })
  const store = await getStore()
  const mode = portalMode()
  const result = await setBuilderLoginStatus(
    { store, now: new Date(), mode, notify: createNotify(store, mode) },
    auth.current.worker.id,
    { accountId: id, status },
  )
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ login: result.account })
}

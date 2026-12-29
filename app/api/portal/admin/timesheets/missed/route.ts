import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { portalMode } from "@/lib/portal/config"
import { createNotify } from "@/lib/portal/notify"
import { recordMissedTimesheet } from "@/lib/portal/services"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function POST(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  if (!body) return NextResponse.json({ error: "Send the missed timesheet as JSON." }, { status: 400 })
  const store = await getStore()
  const mode = portalMode()
  const result = await recordMissedTimesheet(
    { store, now: new Date(), mode, notify: createNotify(store, mode) },
    auth.current.worker.id,
    {
      workerId: String(body.workerId || ""),
      placementRef: String(body.placementRef || ""),
      workDate: String(body.workDate || ""),
      start: String(body.start || ""),
      finish: String(body.finish || ""),
      breakMinutes: Number(body.breakMinutes),
      breakStart: typeof body.breakStart === "string" ? body.breakStart : undefined,
      reason: String(body.reason || ""),
      tasks: typeof body.tasks === "string" ? body.tasks : undefined,
    },
  )
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ id: result.id, hours: result.hours })
}

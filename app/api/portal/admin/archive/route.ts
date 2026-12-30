import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { buildArchiveZip } from "@/lib/portal/archive"
import { payRunWeek } from "@/lib/portal/pay"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const url = new URL(request.url)
  const week = url.searchParams.get("week") || undefined
  const month = url.searchParams.get("month") || undefined
  const input = week || month ? { week: week || undefined, month: month || undefined } : { week: payRunWeek(new Date()).label }
  const result = await buildArchiveZip(await getStore(), auth.current.worker.id, input, new Date())
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return new NextResponse(new Uint8Array(result.zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="' + result.filename + '"',
    },
  })
}

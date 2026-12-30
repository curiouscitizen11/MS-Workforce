import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { payRunWeek } from "@/lib/portal/pay"
import { exportPayrollCsv } from "@/lib/portal/payroll-admin"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const url = new URL(request.url)
  const payWeek = url.searchParams.get("week") || payRunWeek(new Date()).label
  const exportId = url.searchParams.get("id") || undefined
  const result = await exportPayrollCsv(await getStore(), auth.current.worker.id, { payWeek, exportId }, new Date())
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return new NextResponse(result.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + result.filename + '"',
    },
  })
}

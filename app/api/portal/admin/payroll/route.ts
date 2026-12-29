import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { payRunWeek } from "@/lib/portal/pay"
import { activePayrollExport, approvedPayrollSheets, createPayrollExport } from "@/lib/portal/payroll-admin"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const url = new URL(request.url)
  const payWeek = url.searchParams.get("week") || payRunWeek(new Date()).label
  const store = await getStore()
  const [sheets, active, exports] = await Promise.all([
    approvedPayrollSheets(store, payWeek),
    activePayrollExport(store, payWeek),
    store.payrollExports.all(),
  ])
  return NextResponse.json({ payWeek, sheets: sheets.map((sheet) => sheet.id), active, exports: exports.filter((row) => row.payWeek === payWeek) })
}

export async function POST(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as { payWeek?: string } | null
  const payWeek = body?.payWeek?.trim() || payRunWeek(new Date()).label
  const result = await createPayrollExport(await getStore(), auth.current.worker.id, payWeek, new Date())
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ payroll: result.payroll })
}

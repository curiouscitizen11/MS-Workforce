import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { voidPayrollExport } from "@/lib/portal/payroll-admin"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = (await request.json().catch(() => null)) as { reason?: string } | null
  const result = await voidPayrollExport(await getStore(), auth.current.worker.id, id, body?.reason || "", new Date())
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ payroll: result.payroll })
}

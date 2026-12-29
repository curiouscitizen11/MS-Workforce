import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { exportDraftInvoiceCsv } from "@/lib/portal/invoice-admin"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const result = await exportDraftInvoiceCsv(await getStore(), auth.current.worker.id, { draftId: id }, new Date())
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return new NextResponse(result.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + result.filename + '"',
    },
  })
}

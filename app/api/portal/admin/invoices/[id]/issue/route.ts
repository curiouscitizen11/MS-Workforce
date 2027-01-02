import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { markInvoiceIssued } from "@/lib/portal/invoice-lifecycle"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = (await request.json().catch(() => null)) as { xeroInvoiceNumber?: string; issueDate?: string; dueDate?: string } | null
  const result = await markInvoiceIssued(
    await getStore(),
    auth.current.worker.id,
    id,
    { xeroInvoiceNumber: body?.xeroInvoiceNumber || "", issueDate: body?.issueDate || "", dueDate: body?.dueDate },
    new Date(),
  )
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ draft: result.draft })
}

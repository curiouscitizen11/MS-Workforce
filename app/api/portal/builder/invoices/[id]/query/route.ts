import { NextResponse } from "next/server"
import { requireBuilderApi } from "@/lib/portal/builder-api"
import { submitInvoiceQuery } from "@/lib/portal/invoice-lifecycle"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireBuilderApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const body = (await request.json().catch(() => null)) as { note?: string; lineId?: string; timesheetId?: string } | null
  const result = await submitInvoiceQuery(
    await getStore(),
    auth.current.account.id,
    auth.current.account.builderId,
    { invoiceId: id, note: body?.note || "", lineId: body?.lineId, timesheetId: body?.timesheetId },
    new Date(),
  )
  if (!result.ok) {
    const status = result.error === "That invoice was not found." ? 404 : 400
    return NextResponse.json({ error: result.error }, { status })
  }
  return NextResponse.json({ query: result.query })
}

import { NextResponse } from "next/server"
import { requireBuilderApi } from "@/lib/portal/builder-api"
import { invoiceForBuilder } from "@/lib/portal/builder-invoices"
import { sydneyToday } from "@/lib/portal/dates"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireBuilderApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const invoice = await invoiceForBuilder(await getStore(), auth.current.account.builderId, id, sydneyToday())
  if (!invoice) return NextResponse.json({ error: "Invoice not found." }, { status: 404 })
  return NextResponse.json({ invoice })
}

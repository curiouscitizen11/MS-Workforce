import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { resolveInvoiceQuery } from "@/lib/portal/invoice-lifecycle"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const result = await resolveInvoiceQuery(await getStore(), auth.current.worker.id, id, new Date())
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ query: result.query })
}

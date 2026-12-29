import { NextResponse } from "next/server"
import { requireAdminApi } from "@/lib/portal/admin-api"
import { createDraftInvoices } from "@/lib/portal/invoice-admin"
import { payRunWeek } from "@/lib/portal/pay"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET() {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const drafts = await (await getStore()).invoiceDrafts.all()
  return NextResponse.json({ drafts })
}

export async function POST(request: Request) {
  const auth = await requireAdminApi()
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as { payWeek?: string } | null
  const payWeek = body?.payWeek?.trim() || payRunWeek(new Date()).label
  const result = await createDraftInvoices(await getStore(), auth.current.worker.id, payWeek, new Date())
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 })
  return NextResponse.json({ drafts: result.drafts })
}

import { NextResponse } from "next/server"
import { requireBuilderApi } from "@/lib/portal/builder-api"
import { invoiceRecordForBuilder } from "@/lib/portal/builder-invoices"
import { buildInvoicePdf, invoicePdfFilename, invoicePdfNumber } from "@/lib/portal/invoice-pdf"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireBuilderApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const draft = await invoiceRecordForBuilder(await getStore(), auth.current.account.builderId, id)
  if (!draft) return NextResponse.json({ error: "Invoice not found." }, { status: 404 })
  const pdf = await buildInvoicePdf(draft)
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="' + invoicePdfFilename(invoicePdfNumber(draft)) + '"',
      "Cache-Control": "no-store",
    },
  })
}

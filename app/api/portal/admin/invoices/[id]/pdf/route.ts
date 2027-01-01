import { NextResponse } from "next/server"
import { buildInvoicePdf, invoicePdfFilename, invoicePdfNumber } from "@/lib/portal/invoice-pdf"
import { readSession } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const current = await readSession()
  if (!current) return NextResponse.json({ error: "Admin login is required." }, { status: 401 })
  if (current.worker.role !== "admin") return NextResponse.json({ error: "Admin login is required." }, { status: 403 })
  const { id } = await context.params
  const draft = await (await getStore()).invoiceDrafts.get(id)
  if (!draft) return NextResponse.json({ error: "That draft invoice was not found." }, { status: 404 })
  const pdf = await buildInvoicePdf(draft)
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="' + invoicePdfFilename(invoicePdfNumber(draft)) + '"',
      "Cache-Control": "no-store",
    },
  })
}

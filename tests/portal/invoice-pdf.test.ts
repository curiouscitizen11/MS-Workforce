import { inflateSync } from "zlib"
import { describe, expect, it } from "vitest"
import { buildInvoicePdf, invoicePdfFilename, pdfSafeText } from "@/lib/portal/invoice-pdf"
import type { InvoiceDraft, InvoiceLine } from "@/lib/portal/types"

function decodePdfHex(text: string): string {
  return text.replace(/<([0-9A-Fa-f]+)>/g, (_, hex: string) => {
    if (hex.length % 2 !== 0) return ""
    return Buffer.from(hex, "hex").toString("latin1")
  })
}

function extractPdfText(bytes: Uint8Array): string {
  const latin = Buffer.from(bytes).toString("latin1")
  const parts = [latin]
  const re = /stream\r?\n([\s\S]*?)endstream/g
  let match: RegExpExecArray | null
  while ((match = re.exec(latin))) {
    const raw = Buffer.from(match[1].replace(/^\r?\n/, "").replace(/\r?\n$/, ""), "latin1")
    try {
      parts.push(inflateSync(raw).toString("latin1"))
    } catch {
      parts.push(raw.toString("latin1"))
    }
  }
  return decodePdfHex(parts.join("\n"))
}

function sampleLine(partial: Partial<InvoiceLine> = {}): InvoiceLine {
  return {
    timesheetId: "ts-1",
    workerId: "w-sam",
    workerName: "Sam Lee",
    role: "Labourer",
    placementRef: "P-2026-017",
    workDate: "2027-01-11",
    start: "07:00",
    finish: "15:30",
    hoursWorked: 8,
    hoursBilled: 8,
    unitAmount: 65,
    lineAmount: 520,
    flags: [],
    provisional: false,
    minimumApplied: false,
    description: "Sam Lee, Labourer",
    ...partial,
  }
}

function sampleDraft(partial: Partial<InvoiceDraft> = {}): InvoiceDraft {
  return {
    id: "inv-1",
    draftNumber: "DRAFT-20270114-001",
    builderId: "builder-example",
    builderName: "Example Build Co",
    poNumber: "PO-17",
    payWeek: "2027-01-07 to 2027-01-13",
    payWeekStart: "2027-01-07",
    payWeekEnd: "2027-01-13",
    invoiceDate: "2027-01-14",
    dueDate: "2027-01-28",
    lines: [sampleLine()],
    subtotal: 520,
    gst: 52,
    total: 572,
    builderReplyStatus: "pending",
    status: "draft",
    createdAt: "2027-01-14T00:00:00.000Z",
    createdBy: "w-mav",
    createdByName: "Marek",
    ...partial,
  }
}

describe("draft invoice PDF", () => {
  it("builds a branded A4 PDF with invoice number, totals, DRAFT badge and no Pty Ltd", async () => {
    const pdf = await buildInvoicePdf(sampleDraft())
    const header = Buffer.from(pdf.subarray(0, 5)).toString("latin1")
    expect(header).toBe("%PDF-")
    const text = extractPdfText(pdf)
    expect(text).toContain("MS Workforce")
    expect(text).toContain("DRAFT-20270114-001")
    expect(text).toContain("Example Build Co")
    expect(text).toContain("PO-17")
    expect(text).toContain("14/01/2027")
    expect(text).toContain("01/02/2027")
    expect(text).toContain("Sam Lee")
    expect(text).toContain("$520.00")
    expect(text).toContain("$52.00")
    expect(text).toContain("$572.00")
    expect(text).toContain("Payment due within 14 days")
    expect(text).toContain("DRAFT")
    expect(text).toContain("hello@msworkforce.au")
    expect(text).toContain("www.msworkforce.au")
    expect(text).toContain("Tax invoice details pending registration")
    expect(text).toContain("DRAFT - not a tax invoice")
    expect(text).not.toContain("Pty Ltd")
    expect(invoicePdfFilename("DRAFT-20270114-001")).toBe("MS-Workforce-Invoice-DRAFT-20270114-001.pdf")
  })

  it("marks a void draft as VOID and notes the 4-hour minimum and weekend flag", async () => {
    const pdf = await buildInvoicePdf(
      sampleDraft({
        status: "void",
        lines: [
          sampleLine({
            hoursWorked: 3,
            hoursBilled: 4,
            unitAmount: 65,
            lineAmount: 260,
            minimumApplied: true,
            flags: ["3.0 hrs worked -> 4.0 hrs billed (4-hr minimum)", "Saturday"],
            workDate: "2027-01-09",
          }),
        ],
        subtotal: 260,
        gst: 26,
        total: 286,
      }),
    )
    const text = extractPdfText(pdf)
    expect(Buffer.from(pdf.subarray(0, 5)).toString("latin1")).toBe("%PDF-")
    expect(text).toContain("VOID")
    expect(text).toContain("4-hr minimum")
    expect(text).toContain("Saturday")
    expect(text).toContain("$286.00")
    expect(text).not.toContain("Pty Ltd")
  })

  it("notes a 30-minute increment on billed hours", async () => {
    const pdf = await buildInvoicePdf(
      sampleDraft({
        lines: [
          sampleLine({
            hoursWorked: 4.25,
            hoursBilled: 4.5,
            unitAmount: 65,
            lineAmount: 292.5,
            flags: ["4.25 hrs worked -> 4.5 hrs billed (30-min increment)"],
          }),
        ],
        subtotal: 292.5,
        gst: 29.25,
        total: 321.75,
      }),
    )
    const text = extractPdfText(pdf)
    expect(text).toContain("30-min")
    expect(text).toContain("increment")
    expect(text).toContain("$321.75")
  })

  it("shows quantity instead of hours on allowance lines", async () => {
    const pdf = await buildInvoicePdf(
      sampleDraft({
        lines: [
          sampleLine(),
          sampleLine({
            lineId: "ts-1:meal-allowance",
            kind: "meal-allowance",
            hoursBilled: 1,
            unitAmount: 19.74,
            lineAmount: 19.74,
            description: "Meal allowance",
          }),
        ],
        subtotal: 539.74,
        gst: 53.97,
        total: 593.71,
      }),
    )
    const text = extractPdfText(pdf)
    expect(text).toContain("Hours / Qty")
    expect(text).toContain("1 Tj")
    expect(text).toContain("$19.74")
  })

  it("normalizes accented worker names to WinAnsi-safe ASCII", async () => {
    expect(pdfSafeText("Smoranč")).toBe("Smoranc")
    expect(pdfSafeText("Dvořák")).toBe("Dvorak")
    expect(pdfSafeText("René")).toBe("Rene")
    const pdf = await buildInvoicePdf(
      sampleDraft({
        lines: [sampleLine({ workerName: "Jan Dvořák" })],
      }),
    )
    const text = extractPdfText(pdf)
    expect(text).toContain("Jan Dvorak")
    expect(text).not.toContain("Dvo ák")
    expect(text).not.toContain("Dvoák")
  })

  it("labels an issued PDF with the Xero invoice number and no draft watermark text", async () => {
    const pdf = await buildInvoicePdf(
      sampleDraft({
        status: "issued",
        xeroInvoiceNumber: "INV-1042",
        issueDate: "2027-01-18",
        dueDate: "2027-02-01",
        locked: true,
      }),
    )
    const text = extractPdfText(pdf)
    expect(text).toContain("INV-1042")
    expect(text).toContain("Invoice")
    expect(text).toContain("INV-1042")
    expect(text).toContain("18/01/2027")
    expect(text).toContain("01/02/2027")
    expect(text).toContain("Tax invoice details pending registration")
    expect(text).toContain("Payment details pending registration")
    expect(text).not.toContain("DRAFT - not a tax invoice")
    expect(text).not.toContain("Pty Ltd")
  })
})

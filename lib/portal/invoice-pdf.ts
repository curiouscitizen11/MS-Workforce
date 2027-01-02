import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib"
import { invoiceIsIssuedLike, plannedDueFromMonday } from "@/lib/portal/builder-invoices"
import { companyAbn, companyPaymentLines, taxInvoiceDetailsLabel, taxInvoiceDetailsReady } from "@/lib/portal/company"
import { formatBillHours, formatMoney, formatXeroDate, hoursLabel } from "@/lib/portal/invoices"
import type { InvoiceDraft, InvoiceLine } from "@/lib/portal/types"

const A4_WIDTH = 595.28
const A4_HEIGHT = 841.89
const MARGIN = 40
const CONTENT_WIDTH = A4_WIDTH - MARGIN * 2
const NAVY = rgb(0.043, 0.102, 0.18)
const TEAL = rgb(0.18, 0.769, 0.714)
const MUTED = rgb(0.35, 0.4, 0.48)
const LINE = rgb(0.78, 0.82, 0.86)
const WHITE = rgb(1, 1, 1)
const WATERMARK = rgb(0.82, 0.18, 0.18)

export function invoiceAbnLabel(env: NodeJS.ProcessEnv = process.env): string {
  return companyAbn(undefined, env) || "Pending registration"
}

export function invoicePdfFilename(invoiceNumber: string): string {
  const safe = invoiceNumber.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "draft"
  return "MS-Workforce-Invoice-" + safe + ".pdf"
}

export function invoicePdfNumber(draft: InvoiceDraft): string {
  if (invoiceIsIssuedLike(draft) && draft.xeroInvoiceNumber) return draft.xeroInvoiceNumber
  return draft.draftNumber
}

export function invoicePdfBadge(status: InvoiceDraft["status"]): "DRAFT" | "VOID" | null {
  if (status === "void") return "VOID"
  if (status === "issued" || status === "paid" || status === "entered-in-xero") return null
  return "DRAFT"
}

export function pdfSafeText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[–—]/g, "-")
    .replace(/→/g, "->")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

function pdfSafe(value: string): string {
  return pdfSafeText(value)
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const words = pdfSafe(text).split(" ").filter(Boolean)
  if (!words.length) return [""]
  const lines: string[] = []
  let current = ""
  for (const word of words) {
    const next = current ? current + " " + word : word
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next
      continue
    }
    if (current) lines.push(current)
    current = word
  }
  if (current) lines.push(current)
  return lines
}

function isAllowanceLine(line: InvoiceLine): boolean {
  return line.kind === "meal-allowance" || line.kind === "fares" || line.kind === "lafha" || line.kind === "vehicle"
}

function hoursCell(line: InvoiceLine): string {
  if (!isAllowanceLine(line)) return formatBillHours(line.hoursBilled)
  if (line.kind === "lafha") return formatBillHours(line.hoursBilled) + " day"
  if (line.kind === "vehicle") return formatBillHours(line.hoursBilled) + " km"
  return "1"
}

function flagNotes(line: InvoiceLine): string {
  const notes: string[] = []
  const billedNote = hoursLabel(line.hoursWorked, line.hoursBilled)
  if (billedNote?.includes("4-hr minimum")) notes.push("4-hr minimum")
  if (billedNote?.includes("30-min increment")) notes.push("30-min increment")
  if (line.kind === "overtime-first") notes.push("Overtime first 2 hours")
  if (line.kind === "overtime-after") notes.push("Overtime after 2 hours")
  if (line.kind === "meal-penalty") notes.push("Host-required meal-break penalty")
  if (line.kind === "meal-allowance") notes.push("Meal allowance")
  if (line.kind === "crib") notes.push("Missed crib break")
  if (line.kind === "fares") notes.push("Fares")
  if (line.kind === "lafha") notes.push("Living away from home")
  if (line.kind === "vehicle") notes.push("Own vehicle")
  for (const flag of line.flags) {
    const lower = flag.toLowerCase()
    if (
      lower.includes("saturday") ||
      lower.includes("sunday") ||
      lower.includes("public holiday") ||
      lower.includes("over 8") ||
      lower.includes("overtime") ||
      lower.includes("weekend")
    ) {
      notes.push(flag)
    }
  }
  return Array.from(new Set(notes)).join(", ")
}

type Fonts = { regular: PDFFont; bold: PDFFont }

function drawWatermark(page: PDFPage, fonts: Fonts, badge: "DRAFT" | "VOID") {
  page.drawText(badge, {
    x: 150,
    y: 360,
    size: 84,
    font: fonts.bold,
    color: WATERMARK,
    rotate: degrees(32),
    opacity: 0.12,
  })
}

function drawHeader(page: PDFPage, fonts: Fonts, badge: "DRAFT" | "VOID" | null, details: string) {
  page.drawRectangle({ x: 0, y: A4_HEIGHT - 78, width: A4_WIDTH, height: 78, color: NAVY })
  page.drawText("MS Workforce", {
    x: MARGIN,
    y: A4_HEIGHT - 36,
    size: 20,
    font: fonts.bold,
    color: WHITE,
  })
  page.drawText(pdfSafe(details), {
    x: MARGIN,
    y: A4_HEIGHT - 54,
    size: 9,
    font: fonts.regular,
    color: TEAL,
  })
  page.drawText("hello@msworkforce.au  |  www.msworkforce.au", {
    x: MARGIN,
    y: A4_HEIGHT - 68,
    size: 9,
    font: fonts.regular,
    color: WHITE,
  })
  if (badge) {
    const label = badge
    const width = fonts.bold.widthOfTextAtSize(label, 12) + 18
    page.drawRectangle({
      x: A4_WIDTH - MARGIN - width,
      y: A4_HEIGHT - 48,
      width,
      height: 22,
      color: badge === "VOID" ? WATERMARK : TEAL,
    })
    page.drawText(label, {
      x: A4_WIDTH - MARGIN - width + 9,
      y: A4_HEIGHT - 42,
      size: 12,
      font: fonts.bold,
      color: badge === "VOID" ? WHITE : NAVY,
    })
  }
}

function drawFooter(page: PDFPage, fonts: Fonts, pageNumber: number, pageCount: number, issued: boolean) {
  page.drawText(issued ? "Xero issued the final invoice. This PDF is a portal copy." : "DRAFT - not a tax invoice. Xero issues the final invoice.", {
    x: MARGIN,
    y: 24,
    size: 8,
    font: fonts.regular,
    color: MUTED,
  })
  const label = "Page " + pageNumber + " of " + pageCount
  page.drawText(label, {
    x: A4_WIDTH - MARGIN - fonts.regular.widthOfTextAtSize(label, 8),
    y: 24,
    size: 8,
    font: fonts.regular,
    color: MUTED,
  })
}

export async function buildInvoicePdf(draft: InvoiceDraft, _options?: { abn?: string }): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const fonts: Fonts = {
    regular: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
  }
  const issued = invoiceIsIssuedLike(draft)
  const details = taxInvoiceDetailsLabel()
  const badge = invoicePdfBadge(draft.status)
  const pages: PDFPage[] = []

  const addPage = () => {
    const page = doc.addPage([A4_WIDTH, A4_HEIGHT])
    pages.push(page)
    if (badge) drawWatermark(page, fonts, badge)
    drawHeader(page, fonts, badge, details)
    return page
  }

  let page = addPage()
  let y = A4_HEIGHT - 104

  const ensure = (needed: number) => {
    if (y - needed >= 48) return
    page = addPage()
    y = A4_HEIGHT - 104
  }

  const write = (text: string, size: number, font: PDFFont, color = NAVY, x = MARGIN) => {
    page.drawText(pdfSafe(text), { x, y, size, font, color })
  }

  write(issued ? (taxInvoiceDetailsReady() ? "Tax invoice" : "Invoice") : "DRAFT - not a tax invoice", 14, fonts.bold)
  y -= 20
  if (!taxInvoiceDetailsReady()) {
    write("Tax invoice details pending registration", 10, fonts.regular, MUTED)
    y -= 16
  }
  write("Builder: " + draft.builderName, 11, fonts.bold)
  y -= 16
  write("PO / Reference: " + (draft.poNumber || "None"), 10, fonts.regular)
  y -= 14
  write("Invoice number: " + invoicePdfNumber(draft), 10, fonts.regular)
  y -= 14
  write((issued ? "Issue date: " : "Draft date: ") + formatXeroDate(issued && draft.issueDate ? draft.issueDate : draft.invoiceDate), 10, fonts.regular)
  y -= 14
  write(
    "Due date: " + formatXeroDate(issued ? draft.dueDate : plannedDueFromMonday(draft.payWeekEnd)) + "  (14-day terms from the Monday send)",
    10,
    fonts.regular,
  )
  y -= 22

  const cols = [
    { key: "worker", label: "Worker", width: 88 },
    { key: "role", label: "Role", width: 72 },
    { key: "date", label: "Date", width: 62 },
    { key: "time", label: "Start-Finish", width: 70 },
    { key: "hours", label: "Hours / Qty", width: 88 },
    { key: "rate", label: "Rate ex-GST", width: 68 },
    { key: "amount", label: "Amount ex-GST", width: 67 },
  ] as const

  const drawTableHeader = () => {
    ensure(22)
    page.drawRectangle({ x: MARGIN, y: y - 6, width: CONTENT_WIDTH, height: 20, color: NAVY })
    let x = MARGIN + 4
    for (const col of cols) {
      page.drawText(col.label, { x, y, size: 7.5, font: fonts.bold, color: WHITE })
      x += col.width
    }
    y -= 22
  }

  drawTableHeader()

  for (const line of draft.lines) {
    const hours = hoursCell(line)
    const notes = flagNotes(line)
    const workerLines = wrapText(line.workerName, fonts.regular, 8, cols[0].width - 6)
    const roleLines = wrapText(line.role || "-", fonts.regular, 8, cols[1].width - 6)
    const hourLines = wrapText(hours, fonts.regular, 8, cols[4].width - 6)
    const rowLines = Math.max(workerLines.length, roleLines.length, hourLines.length, 1)
    const extra = notes ? 12 : 0
    const rowHeight = rowLines * 11 + extra + 8
    if (y - rowHeight < 48) {
      page = addPage()
      y = A4_HEIGHT - 104
      drawTableHeader()
    }
    page.drawLine({
      start: { x: MARGIN, y: y + 10 },
      end: { x: MARGIN + CONTENT_WIDTH, y: y + 10 },
      thickness: 0.4,
      color: LINE,
    })
    const values = [
      workerLines,
      roleLines,
      [formatXeroDate(line.workDate)],
      [line.start + "-" + line.finish],
      hourLines,
      [formatMoney(line.unitAmount)],
      [formatMoney(line.lineAmount)],
    ]
    let x = MARGIN + 4
    values.forEach((cellLines, index) => {
      cellLines.forEach((text, lineIndex) => {
        page.drawText(pdfSafe(text), {
          x,
          y: y - lineIndex * 11,
          size: 8,
          font: fonts.regular,
          color: NAVY,
        })
      })
      x += cols[index].width
    })
    y -= rowLines * 11
    if (notes) {
      page.drawText(pdfSafe(notes), { x: MARGIN + 4, y, size: 7.5, font: fonts.regular, color: MUTED })
      y -= 12
    }
    y -= 8
  }

  ensure(110)
  y -= 8
  const boxTop = y + 12
  const boxHeight = 92
  page.drawRectangle({
    x: MARGIN + 250,
    y: boxTop - boxHeight,
    width: CONTENT_WIDTH - 250,
    height: boxHeight,
    borderColor: NAVY,
    borderWidth: 1,
    color: rgb(0.96, 0.98, 0.98),
  })
  const summaryX = MARGIN + 262
  const summary = [
    ["Subtotal ex-GST", formatMoney(draft.subtotal)],
    ["GST (10%)", formatMoney(draft.gst)],
    ["Total incl. GST", formatMoney(draft.total)],
  ] as const
  let summaryY = boxTop - 20
  summary.forEach(([label, value], index) => {
    const font = index === 2 ? fonts.bold : fonts.regular
    page.drawText(label, { x: summaryX, y: summaryY, size: 10, font, color: NAVY })
    page.drawText(value, {
      x: MARGIN + CONTENT_WIDTH - 12 - font.widthOfTextAtSize(value, 10),
      y: summaryY,
      size: 10,
      font,
      color: NAVY,
    })
    summaryY -= 18
  })
  y = boxTop - boxHeight - 22
  write("Payment due within 14 days.", 10, fonts.bold)
  y -= 16
  if (issued) {
    for (const line of companyPaymentLines()) {
      write(line, 9, fonts.regular, MUTED)
      y -= 12
    }
    write("This is a portal copy of the invoice issued in Xero.", 9, fonts.regular, MUTED)
  } else {
    write("DRAFT - not a tax invoice. This is a draft for review. Xero issues the final invoice.", 9, fonts.regular, MUTED)
  }

  pages.forEach((item, index) => drawFooter(item, fonts, index + 1, pages.length, issued))
  return doc.save()
}

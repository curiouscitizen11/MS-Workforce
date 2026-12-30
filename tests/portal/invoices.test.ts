import { describe, expect, it } from "vitest"
import { createDraftInvoices, exportDraftInvoiceCsv, voidDraftInvoice } from "@/lib/portal/invoice-admin"
import {
  billedHours,
  buildInvoiceLine,
  csvEscape,
  dueDateForInvoice,
  formatXeroDate,
  hoursLabel,
  invoiceDateForPayWeek,
  invoiceTotals,
  xeroInvoiceCsv,
  XERO_INVOICE_HEADERS,
} from "@/lib/portal/invoices"
import { weekContaining } from "@/lib/portal/pay"
import { approveTimesheetForPay, recordMissedTimesheet, type Ctx } from "@/lib/portal/services"
import { createNotify } from "@/lib/portal/notify"
import { createMemoryStore } from "@/lib/portal/store"
import type { InvoiceDraft, RateSnapshot, Timesheet } from "@/lib/portal/types"

const sampleSnapshot: RateSnapshot = {
  payRateUsed: 35.55,
  chargeRateUsed: 65,
  faresApplicable: true,
  rateSource: "role-worker",
  snapshotAt: "2027-01-14T00:00:00.000Z",
  rateCardId: "rate-sample",
  dailyFares: 22.41,
}

function line(partial: {
  id: string
  workerName: string
  workDate: string
  hours: number
  start?: string
  finish?: string
  snapshot?: RateSnapshot
}) {
  const built = buildInvoiceLine({
    timesheetId: partial.id,
    workerId: partial.id,
    workerName: partial.workerName,
    role: "General labourer",
    placementRef: "P-2027-001",
    workDate: partial.workDate,
    start: partial.start || "07:00",
    finish: partial.finish || "15:30",
    hoursWorked: partial.hours,
    snapshot: partial.snapshot || sampleSnapshot,
  })
  if ("error" in built) throw new Error(built.error)
  return built
}

describe("4-hour minimum and invoice flags", () => {
  it("bills 3 hours as 4, leaves 4 and 8 unchanged, and rounds later hours up to 30 minutes", () => {
    expect(billedHours(3)).toBe(4)
    expect(billedHours(4)).toBe(4)
    expect(billedHours(4.25)).toBe(4.5)
    expect(billedHours(4.5)).toBe(4.5)
    expect(billedHours(4 + 31 / 60)).toBe(5)
    expect(billedHours(8)).toBe(8)
    expect(hoursLabel(3, 4)).toBe("3.0 hrs worked → 4.0 hrs billed (4-hr minimum)")
    expect(hoursLabel(4, 4)).toBeNull()
    expect(hoursLabel(4.25, 4.5)).toBe("4.25 hrs worked → 4.5 hrs billed (30-min increment)")
  })

  it("flags Saturday and overtime, and uses a matching weekend or overtime charge when the snapshot has one", () => {
    const saturdayOrdinary = line({ id: "sat", workerName: "Worker B", workDate: "2027-01-09", hours: 8 })
    expect(saturdayOrdinary.provisional).toBe(true)
    expect(saturdayOrdinary.unitAmount).toBe(65)
    expect(saturdayOrdinary.flags.join(" ")).toMatch(/Saturday/)
    expect(saturdayOrdinary.flags.join(" ")).toMatch(/provisional ordinary rate/)

    const saturdayRated = line({
      id: "sat-rate",
      workerName: "Worker B",
      workDate: "2027-01-09",
      hours: 8,
      snapshot: { ...sampleSnapshot, saturdayChargeRate: 90 },
    })
    expect(saturdayRated.provisional).toBe(false)
    expect(saturdayRated.unitAmount).toBe(90)
    expect(saturdayRated.flags.join(" ")).toMatch(/Saturday charge rate applied/)

    const overtime = line({
      id: "ot",
      workerName: "Worker A",
      workDate: "2027-01-11",
      hours: 9,
      finish: "16:30",
      snapshot: { ...sampleSnapshot, overtimeChargeRate: 80 },
    })
    expect(overtime.unitAmount).toBe(80)
    expect(overtime.flags.join(" ")).toMatch(/Over 8 hours/)
    expect(overtime.provisional).toBe(false)
  })
})

describe("worked sample week 7-13 Jan 2027", () => {
  it("reproduces $1,300.00 ex GST, $130.00 GST and $1,430.00 including GST", () => {
    const week = weekContaining("2027-01-11")
    expect(week.label).toBe("2027-01-07 to 2027-01-13")
    expect(invoiceDateForPayWeek(week.end)).toBe("2027-01-14")
    expect(dueDateForInvoice("2027-01-14")).toBe("2027-01-28")

    const lines = [
      line({ id: "a-mon", workerName: "Worker A", workDate: "2027-01-11", hours: 8 }),
      line({ id: "a-tue", workerName: "Worker A", workDate: "2027-01-12", hours: 3, finish: "10:30" }),
      line({ id: "b-sat", workerName: "Worker B", workDate: "2027-01-09", hours: 8 }),
    ]
    expect(lines[0].lineAmount).toBe(520)
    expect(lines[1].hoursBilled).toBe(4)
    expect(lines[1].lineAmount).toBe(260)
    expect(lines[1].flags.join(" ")).toContain("3.0 hrs worked → 4.0 hrs billed (4-hr minimum)")
    expect(lines[2].lineAmount).toBe(520)
    expect(lines[2].provisional).toBe(true)
    const totals = invoiceTotals(lines)
    expect(totals.subtotal).toBe(1300)
    expect(totals.gst).toBe(130)
    expect(totals.total).toBe(1430)
  })
})

describe("Xero sales invoice CSV", () => {
  it("uses the AU template headers, DD/MM/YYYY dates, GST on Income and RFC-4180 escaping", () => {
    const draft: InvoiceDraft = {
      id: "inv-1",
      draftNumber: "DRAFT-20270114-001",
      builderId: "bld-1",
      builderName: 'Example, "Build" Co',
      poNumber: "PO-9",
      payWeek: "2027-01-07 to 2027-01-13",
      payWeekStart: "2027-01-07",
      payWeekEnd: "2027-01-13",
      invoiceDate: "2027-01-14",
      dueDate: "2027-01-28",
      lines: [
        line({
          id: "quote",
          workerName: "Worker A",
          workDate: "2027-01-11",
          hours: 8,
        }),
      ],
      subtotal: 520,
      gst: 52,
      total: 572,
      builderReplyStatus: "pending",
      status: "draft",
      createdAt: "2027-01-14T00:00:00.000Z",
      createdBy: "w-mav",
      createdByName: "Marek",
    }
    draft.lines[0].description = 'Worker A, note with comma, quote " and\nline'
    const csv = xeroInvoiceCsv([draft])
    const header = csv.split("\n")[0]
    expect(header).toBe(XERO_INVOICE_HEADERS.join(","))
    expect(header).toContain("*ContactName")
    expect(header).toContain("*InvoiceNumber")
    expect(header).toContain("*TaxType")
    expect(csv).toContain("14/01/2027")
    expect(csv).toContain("28/01/2027")
    expect(csv).toContain("GST on Income")
    expect(csv).toContain('"Example, ""Build"" Co"')
    expect(csv).toContain('"Worker A, note with comma, quote "" and\nline"')
    expect(formatXeroDate("2027-01-14")).toBe("14/01/2027")
    expect(csvEscape('a,b')).toBe('"a,b"')
  })
})

describe("double-invoice lock, void, missed timesheet and snapshot", () => {
  const now = new Date("2026-12-29T01:00:00.000Z")

  function harness() {
    const store = createMemoryStore({ seed: true, now })
    const ctx: Ctx = { store, now, mode: "mock", notify: createNotify(store, "mock") }
    return { store, ctx }
  }

  async function approvedSample(store: ReturnType<typeof createMemoryStore>, ctx: Ctx) {
    await store.builders.save({ id: "builder-sample", name: "Sample Builder" })
    await store.placements.save({
      id: "place-sample",
      placementRef: "P-2027-001",
      builderId: "builder-sample",
      role: "General labourer",
    })
    await store.rateCards.save({
      id: "rate-sample",
      level: "role-worker",
      role: "General labourer",
      payRate: 35.55,
      chargeRate: 65,
      faresApplicable: true,
      dailyFares: 22.41,
      startDate: "2026-01-01",
    })
    const sheets: Timesheet[] = [
      {
        id: "ts-a-mon",
        workerId: "w-sam",
        offerId: "",
        placementRef: "P-2027-001",
        workDate: "2027-01-11",
        start: "07:00",
        finish: "15:30",
        breakMinutes: 30,
        totalHours: 8,
        tasks: "Carrying materials",
        incident: false,
        status: "Approved",
        source: "Portal",
        workerName: "Worker A",
        payWeek: "2027-01-07 to 2027-01-13",
        rateSnapshot: sampleSnapshot,
      },
      {
        id: "ts-a-tue",
        workerId: "w-sam",
        offerId: "",
        placementRef: "P-2027-001",
        workDate: "2027-01-12",
        start: "07:00",
        finish: "10:30",
        breakMinutes: 30,
        totalHours: 3,
        tasks: "Carrying materials",
        incident: false,
        status: "Approved",
        source: "Portal",
        workerName: "Worker A",
        payWeek: "2027-01-07 to 2027-01-13",
        rateSnapshot: sampleSnapshot,
      },
      {
        id: "ts-b-sat",
        workerId: "w-alex",
        offerId: "",
        placementRef: "P-2027-001",
        workDate: "2027-01-09",
        start: "07:00",
        finish: "15:30",
        breakMinutes: 30,
        totalHours: 8,
        tasks: "Carrying materials",
        incident: false,
        status: "Approved",
        source: "Portal",
        workerName: "Worker B",
        payWeek: "2027-01-07 to 2027-01-13",
        rateSnapshot: sampleSnapshot,
      },
    ]
    for (const sheet of sheets) await store.timesheets.save(sheet)
    void ctx
  }

  it("locks timesheets to one draft, refuses a second invoice, and releases them on void", async () => {
    const { store, ctx } = harness()
    await approvedSample(store, ctx)
    const created = await createDraftInvoices(store, "w-mav", "2027-01-07 to 2027-01-13", now)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.drafts).toHaveLength(1)
    expect(created.drafts[0].subtotal).toBe(1300)
    expect(created.drafts[0].gst).toBe(130)
    expect(created.drafts[0].total).toBe(1430)
    expect(created.drafts[0].invoiceDate).toBe("2027-01-14")
    expect(created.drafts[0].dueDate).toBe("2027-01-28")
    const locked = await store.timesheets.get("ts-a-mon")
    expect(locked?.invoiceDraftId).toBe(created.drafts[0].id)
    const again = await createDraftInvoices(store, "w-mav", "2027-01-07 to 2027-01-13", now)
    expect(again.ok).toBe(false)
    const voided = await voidDraftInvoice(store, "w-mav", created.drafts[0].id, "Builder queried the Saturday line", now)
    expect(voided.ok).toBe(true)
    const released = await store.timesheets.get("ts-a-mon")
    expect(released?.invoiceDraftId).toBeUndefined()
    const audits = await store.audits.all()
    expect(audits.some((row) => row.action === "invoice-draft-voided" && row.detail?.includes("Saturday"))).toBe(true)
    const rebuilt = await createDraftInvoices(store, "w-mav", "2027-01-07 to 2027-01-13", now)
    expect(rebuilt.ok).toBe(true)
  })

  it("records a missed timesheet outside the 7-day window and snapshots the rate on approval", async () => {
    const { store, ctx } = harness()
    const missed = await recordMissedTimesheet(ctx, "w-mav", {
      workerId: "w-jordan",
      placementRef: "P-2026-022",
      workDate: "2026-12-18",
      start: "07:00",
      finish: "15:30",
      breakMinutes: 30,
      breakStart: "12:00",
      reason: "Worker missed the 7-day window",
    })
    expect(missed.ok).toBe(true)
    if (!missed.ok) return
    const saved = await store.timesheets.get(missed.id)
    expect(saved?.source).toBe("admin-manual")
    expect(saved?.adminManualReason).toBe("Worker missed the 7-day window")
    expect(saved?.adminManualBy).toBe("w-mav")
    expect(saved?.adminManualAt).toBe(now.toISOString())
    const noReason = await recordMissedTimesheet(ctx, "w-mav", {
      workerId: "w-jordan",
      placementRef: "P-2026-022",
      workDate: "2026-12-17",
      start: "07:00",
      finish: "15:30",
      breakMinutes: 30,
      breakStart: "12:00",
      reason: "   ",
    })
    expect(noReason.ok).toBe(false)
    const approved = await approveTimesheetForPay(ctx, "w-mav", missed.id)
    expect(approved.ok).toBe(true)
    const locked = await store.timesheets.get(missed.id)
    expect(locked?.status).toBe("Approved")
    expect(locked?.rateSnapshot?.chargeRateUsed).toBeGreaterThan(0)
    expect(locked?.rateSnapshot?.payRateUsed).toBeGreaterThan(0)
    expect(locked?.rateSnapshot?.rateCardId).toBeTruthy()
    const audits = await store.audits.all()
    expect(audits.some((row) => row.action === "timesheet-admin-manual" && row.detail?.includes("7-day"))).toBe(true)
  })

  it("refuses to approve a missed timesheet when no rate card matches", async () => {
    const { store, ctx } = harness()
    await store.placements.save({
      id: "place-none",
      placementRef: "P-NONE",
      builderId: "builder-example",
      role: "Unrated role",
    })
    const missed = await recordMissedTimesheet(ctx, "w-mav", {
      workerId: "w-sam",
      placementRef: "P-NONE",
      workDate: "2026-12-16",
      start: "07:00",
      finish: "15:30",
      breakMinutes: 30,
      breakStart: "12:00",
      reason: "No card yet",
    })
    expect(missed.ok).toBe(true)
    if (!missed.ok) return
    const approved = await approveTimesheetForPay(ctx, "w-mav", missed.id)
    expect(approved.ok).toBe(false)
    if (approved.ok) return
    expect(approved.error).toMatch(/never treated as zero|No rate card/i)
  })

  it("exports a Xero CSV for a created draft", async () => {
    const { store, ctx } = harness()
    await approvedSample(store, ctx)
    const created = await createDraftInvoices(store, "w-mav", "2027-01-07 to 2027-01-13", now)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const exported = await exportDraftInvoiceCsv(store, "w-mav", { draftId: created.drafts[0].id }, now)
    expect(exported.ok).toBe(true)
    if (!exported.ok) return
    expect(exported.csv.split("\n")[0]).toBe(XERO_INVOICE_HEADERS.join(","))
    expect(exported.csv).toContain("14/01/2027")
    expect(exported.csv).toContain("28/01/2027")
    expect(exported.csv).toContain("GST on Income")
  })
})

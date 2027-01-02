import { describe, expect, it } from "vitest"
import { createDraftInvoices } from "@/lib/portal/invoice-admin"
import { billedHours } from "@/lib/portal/invoices"
import { buildMarginReport, rangeForPayWeek } from "@/lib/portal/margin-report"
import {
  assignFaresDays,
  buildPayrollLine,
  paidHours,
  payHoursLabel,
  PAYROLL_CSV_HEADERS,
  payrollCsvHasForbiddenFields,
  payrollSummaryCsv,
  workerTotalsFromLines,
} from "@/lib/portal/payroll"
import { createPayrollExport, exportPayrollCsv, voidPayrollExport } from "@/lib/portal/payroll-admin"
import { weekContaining } from "@/lib/portal/pay"
import { createMemoryStore } from "@/lib/portal/store"
import { buildArchiveZip } from "@/lib/portal/archive"
import { listZipNames, readZipFile, sha256Hex } from "@/lib/portal/zip"
import type { RateSnapshot, Timesheet } from "@/lib/portal/types"

const sampleSnapshot: RateSnapshot = {
  payRateUsed: 35.55,
  chargeRateUsed: 65,
  faresApplicable: true,
  rateSource: "role-worker",
  snapshotAt: "2027-01-14T00:00:00.000Z",
  rateCardId: "rate-sample",
  dailyFares: 22.41,
  superPercent: 12,
  workersCompPercent: 3.224,
}

function sheet(partial: Partial<Timesheet> & Pick<Timesheet, "id" | "workerId" | "workerName" | "workDate" | "totalHours">): Timesheet {
  return {
    offerId: "",
    placementRef: "P-2027-001",
    start: "07:00",
    finish: "15:30",
    breakMinutes: 30,
    tasks: "Carrying materials",
    incident: false,
    status: "Approved",
    source: "Portal",
    payWeek: "2027-01-07 to 2027-01-13",
    rateSnapshot: sampleSnapshot,
    ...partial,
  }
}

describe("4-hour pay minimum and 30-minute increments", () => {
  it("pays 3h as 4h, keeps 4h and 8h, and rounds later hours up to the next half hour", () => {
    expect(paidHours(3)).toBe(4)
    expect(paidHours(4)).toBe(4)
    expect(paidHours(4.25)).toBe(4.5)
    expect(paidHours(4.5)).toBe(4.5)
    expect(paidHours(4 + 31 / 60)).toBe(5)
    expect(paidHours(8)).toBe(8)
    expect(billedHours(3)).toBe(4)
    expect(billedHours(4)).toBe(4)
    expect(billedHours(4.25)).toBe(4.5)
    expect(billedHours(4.5)).toBe(4.5)
    expect(billedHours(4 + 31 / 60)).toBe(5)
    expect(billedHours(8)).toBe(8)
    expect(payHoursLabel(3, 4)).toBe("3.0 hrs worked → 4.0 hrs paid (4-hr minimum)")
    expect(payHoursLabel(4, 4)).toBeNull()
    expect(payHoursLabel(4.25, 4.5)).toBe("4.25 hrs worked → 4.5 hrs paid (30-min increment)")
  })
})

describe("worked sample week payroll and margin 7-13 Jan 2027", () => {
  const sheets = [
    sheet({ id: "ts-a-mon", workerId: "w-a", workerName: "Worker A", workDate: "2027-01-11", totalHours: 8 }),
    sheet({ id: "ts-a-tue", workerId: "w-a", workerName: "Worker A", workDate: "2027-01-12", totalHours: 3, finish: "10:30" }),
    sheet({ id: "ts-b-sat", workerId: "w-b", workerName: "Worker B", workDate: "2027-01-09", totalHours: 8 }),
  ]

  it("reproduces the payroll check figures", () => {
    const fares = assignFaresDays(sheets)
    const lines = sheets.map((row) => {
      const built = buildPayrollLine({
        timesheetId: row.id,
        workerId: row.workerId,
        workerName: row.workerName,
        workDate: row.workDate,
        start: row.start,
        finish: row.finish,
        breakMinutes: row.breakMinutes,
        hoursWorked: row.totalHours,
        snapshot: sampleSnapshot,
        faresDay: fares.get(row.id) || 0,
      })
      if ("error" in built) throw new Error(built.error)
      return built
    })
    expect(lines[0].grossPayCheck).toBe(284.4)
    expect(lines[0].faresAmount).toBe(22.41)
    expect(lines[0].superCheck).toBe(36.82)
    expect(lines[1].hoursPaid).toBe(4)
    expect(lines[1].grossPayCheck).toBe(142.2)
    expect(lines[1].superCheck).toBe(19.75)
    expect(lines[1].flag).toContain("3.0 hrs worked → 4.0 hrs paid (4-hr minimum)")
    expect(lines[2].dayType).toBe("Saturday")
    expect(lines[2].flag).toMatch(/Saturday/)
    expect(lines[2].penaltyNote).toMatch(/Weekend and public-holiday/)
    const totals = workerTotalsFromLines(lines)
    const workerA = totals.find((row) => row.workerName === "Worker A")
    const workerB = totals.find((row) => row.workerName === "Worker B")
    expect(workerA).toMatchObject({ daysAttended: 2, hoursWorked: 11, hoursPaid: 12, grossPayCheck: 426.6, faresAmount: 44.82, superCheck: 56.57 })
    expect(workerB).toMatchObject({ daysAttended: 1, hoursWorked: 8, hoursPaid: 8, grossPayCheck: 284.4, faresAmount: 22.41, superCheck: 36.82 })
  })

  it("reproduces the margin report sample week exactly", () => {
    const range = rangeForPayWeek("2027-01-07 to 2027-01-13")
    expect(range).toBeTruthy()
    const report = buildMarginReport(
      sheets,
      [{ id: "place-sample", placementRef: "P-2027-001", builderId: "builder-sample", role: "General labourer" }],
      [{ id: "builder-sample", name: "Sample Builder" }],
      range!,
    )
    if ("error" in report) throw new Error(report.error)
    const lineA = report.lines.find((line) => line.timesheetId === "ts-a-mon")
    const lineB = report.lines.find((line) => line.timesheetId === "ts-a-tue")
    const lineC = report.lines.find((line) => line.timesheetId === "ts-b-sat")
    expect(lineA).toMatchObject({ wages: 284.4, fares: 22.41, superCheck: 36.82, workersComp: 11.08, workerCost: 354.71, chargeExGst: 520, margin: 165.29, marginPercent: 31.79 })
    expect(lineB).toMatchObject({ hoursPaid: 4, wages: 142.2, fares: 22.41, superCheck: 19.75, workersComp: 5.94, workerCost: 190.3, chargeExGst: 260, margin: 69.7, marginPercent: 26.81 })
    expect(lineC?.provisional).toBe(true)
    expect(lineC?.flags.join(" ")).toMatch(/Saturday/)
    expect(lineC).toMatchObject({ wages: 284.4, workerCost: 354.71, chargeExGst: 520, margin: 165.29 })
    expect(report.overall).toMatchObject({
      hoursWorked: 19,
      hoursPaid: 20,
      hoursBilled: 20,
      wages: 711,
      fares: 67.23,
      superCheck: 93.39,
      workersComp: 28.1,
      workerCost: 899.72,
      chargeExGst: 1300,
      gst: 130,
      chargeInclGst: 1430,
      margin: 400.28,
      marginPercent: 30.79,
    })
  })
})

describe("payroll CSV columns and escaping", () => {
  it("uses the exact headings, worker totals, and RFC-4180 escaping, with no charge or margin fields", () => {
    const line = buildPayrollLine({
      timesheetId: "ts-quote",
      workerId: "w-a",
      workerName: 'Worker, "A"',
      workDate: "2027-01-11",
      start: "07:00",
      finish: "15:30",
      breakMinutes: 30,
      hoursWorked: 8,
      snapshot: sampleSnapshot,
      faresDay: 1,
    })
    if ("error" in line) throw new Error(line.error)
    line.flag = 'note, with comma, quote " and\nline'
    const csv = payrollSummaryCsv("PAY-20270107-001", "2027-01-07", "2027-01-13", "2027-01-14", [line], workerTotalsFromLines([line]))
    expect(csv.split("\n")[0]).toBe(PAYROLL_CSV_HEADERS.join(","))
    expect(PAYROLL_CSV_HEADERS.join(",")).toBe(
      "payroll_export_id,pay_week_start,pay_week_end,pay_day,worker_id,worker_name,work_date,day,start,finish,break_minutes,hours_worked,hours_paid,minimum_4h_applied,fares_day,day_type,flag,pay_rate_snapshot,gross_pay_check,fares_amount,super_check,timesheet_id,ordinary_hours,overtime_first_hours,overtime_after_hours,penalty_hours,meal_allowance,lafha_amount,vehicle_amount",
    )
    expect(csv).toContain('"Worker, ""A"""')
    expect(csv).toContain('"note, with comma, quote "" and\nline"')
    expect(csv).toContain("WORKER TOTAL")
    expect(payrollCsvHasForbiddenFields(csv)).toBe(false)
    expect(csv.split("\n")[0]).not.toMatch(/charge|margin|tfn|bank|bsb/i)
  })
})

describe("double-pay lock, void and archive", () => {
  const now = new Date("2026-12-29T01:00:00.000Z")

  async function harness() {
    const store = createMemoryStore({ seed: true, now })
    await store.builders.save({ id: "builder-sample", name: "Sample Builder" })
    await store.placements.save({
      id: "place-sample",
      placementRef: "P-2027-001",
      builderId: "builder-sample",
      role: "General labourer",
    })
    const sheets = [
      sheet({ id: "ts-a-mon", workerId: "w-sam", workerName: "Worker A", workDate: "2027-01-11", totalHours: 8 }),
      sheet({ id: "ts-a-tue", workerId: "w-sam", workerName: "Worker A", workDate: "2027-01-12", totalHours: 3, finish: "10:30" }),
      sheet({ id: "ts-b-sat", workerId: "w-alex", workerName: "Worker B", workDate: "2027-01-09", totalHours: 8 }),
    ]
    for (const row of sheets) await store.timesheets.save(row)
    return store
  }

  it("locks timesheets to one payroll export, refuses a second run, and releases them on void", async () => {
    const store = await harness()
    const created = await createPayrollExport(store, "w-mav", "2027-01-07 to 2027-01-13", now)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.payroll.id).toMatch(/^PAY-20270107-/)
    expect((await store.timesheets.get("ts-a-mon"))?.payrollExportId).toBe(created.payroll.id)
    const again = await createPayrollExport(store, "w-mav", "2027-01-07 to 2027-01-13", now)
    expect(again.ok).toBe(false)
    const csv = await exportPayrollCsv(store, "w-mav", { payWeek: "2027-01-07 to 2027-01-13" }, now)
    expect(csv.ok).toBe(true)
    if (!csv.ok) return
    expect(csv.csv.split("\n")[0]).toBe(PAYROLL_CSV_HEADERS.join(","))
    const voided = await voidPayrollExport(store, "w-mav", created.payroll.id, "Need to re-run after a missed Saturday", now)
    expect(voided.ok).toBe(true)
    expect((await store.timesheets.get("ts-a-mon"))?.payrollExportId).toBeUndefined()
    const audits = await store.audits.all()
    expect(audits.some((row) => row.action === "payroll-export-voided" && row.detail?.includes("Saturday"))).toBe(true)
    const rebuilt = await createPayrollExport(store, "w-mav", "2027-01-07 to 2027-01-13", now)
    expect(rebuilt.ok).toBe(true)
  })

  it("refuses a second concurrent export and leaves one active lock", async () => {
    const store = await harness()
    const [first, second] = await Promise.all([
      createPayrollExport(store, "w-mav", "2027-01-07 to 2027-01-13", now),
      createPayrollExport(store, "w-mav", "2027-01-07 to 2027-01-13", now),
    ])
    const wins = [first, second].filter((row) => row.ok)
    const losses = [first, second].filter((row) => !row.ok)
    expect(wins).toHaveLength(1)
    expect(losses).toHaveLength(1)
    const actives = (await store.payrollExports.all()).filter((row) => row.status === "active")
    expect(actives).toHaveLength(1)
    expect((await store.timesheets.get("ts-a-mon"))?.payrollExportId).toBe(actives[0].id)
    expect((await store.timesheets.get("ts-b-sat"))?.payrollExportId).toBe(actives[0].id)
  })

  it("lists approved timesheets that were locked out of an active export", async () => {
    const store = await harness()
    const created = await createPayrollExport(store, "w-mav", "2027-01-07 to 2027-01-13", now)
    expect(created.ok).toBe(true)
    if (!created.ok) return
    await store.timesheets.save(
      sheet({ id: "ts-late", workerId: "w-sam", workerName: "Worker A", workDate: "2027-01-13", totalHours: 8 }),
    )
    const { lateApprovedPayrollSheets } = await import("@/lib/portal/payroll-admin")
    const late = await lateApprovedPayrollSheets(store, "2027-01-07 to 2027-01-13", created.payroll.id)
    expect(late.map((row) => row.id)).toEqual(["ts-late"])
  })

  it("builds a ZIP with CSV, JSON and matching SHA-256 checksums", async () => {
    const store = await harness()
    await createDraftInvoices(store, "w-mav", "2027-01-07 to 2027-01-13", now)
    await createPayrollExport(store, "w-mav", "2027-01-07 to 2027-01-13", now)
    const archive = await buildArchiveZip(store, "w-mav", { week: "2027-01-07 to 2027-01-13" }, now)
    expect(archive.ok).toBe(true)
    if (!archive.ok) return
    const names = listZipNames(archive.zip)
    for (const name of [
      "timesheets.csv",
      "timesheets.json",
      "timesheet-history.csv",
      "timesheet-history.json",
      "rate-snapshots.csv",
      "rate-snapshots.json",
      "rate-cards.csv",
      "rate-cards.json",
      "invoice-drafts.csv",
      "invoice-drafts.json",
      "payroll-exports.csv",
      "payroll-exports.json",
      "audit-log.csv",
      "audit-log.json",
      "SHA256SUMS.txt",
      "manifest.json",
    ]) {
      expect(names).toContain(name)
    }
    const sums = readZipFile(archive.zip, "SHA256SUMS.txt")?.toString("utf8") || ""
    const timesheets = readZipFile(archive.zip, "timesheets.json")
    expect(timesheets).toBeTruthy()
    expect(sums).toContain(sha256Hex(timesheets!) + "  timesheets.json")
    const invoices = readZipFile(archive.zip, "invoice-drafts.json")?.toString("utf8") || ""
    expect(invoices).toContain("Sample Builder")
    const month = await buildArchiveZip(store, "w-mav", { month: "2027-01" }, now)
    expect(month.ok).toBe(true)
  })

  it("still exports the original Hours Xero CSV shape from pay.ts", async () => {
    const { xeroCsv } = await import("@/lib/portal/pay")
    expect(xeroCsv([{ employee: "Sam Lee", date: "2026-12-28", start: "07:00", finish: "15:30", breakMinutes: 30, hours: 8 }]).split("\n")[0]).toBe(
      "employee,date,start,finish,break,hours",
    )
    expect(weekContaining("2027-01-11").label).toBe("2027-01-07 to 2027-01-13")
  })
})

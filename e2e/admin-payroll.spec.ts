import { test, expect } from "@playwright/test"
import { payRunWeek } from "../lib/portal/pay"

test.describe("signed-out payroll screens", () => {
  test("signed-out visitors cannot open payroll, reports or the new APIs", async ({ page, request }) => {
    await page.goto("/portal/admin/payroll")
    await expect(page).toHaveURL(/\/portal\/login/)
    await page.goto("/portal/admin/reports")
    await expect(page).toHaveURL(/\/portal\/login/)
    expect((await request.get("/api/portal/admin/payroll")).status()).toBe(401)
    expect((await request.get("/api/portal/admin/payroll/csv")).status()).toBe(401)
    expect((await request.post("/api/portal/admin/payroll", { data: {} })).status()).toBe(401)
    expect((await request.get("/api/portal/admin/reports")).status()).toBe(401)
    expect((await request.get("/api/portal/admin/archive?month=2026-12")).status()).toBe(401)
    expect((await request.get("/api/portal/admin/xero")).status()).toBe(401)
  })
})

test.describe("admin weekly loop", () => {
  test.use({ storageState: "e2e/.auth/admin.json" })

  test("approve hours, draft invoice, Xero invoice CSV, payroll summary, margin report and 7-year ZIP", async ({ page, request }) => {
    const week = payRunWeek(new Date()).label

    await page.goto("/portal/timesheet/ts-sam-yest")
    await expect(page.getByRole("heading", { name: /Approved for pay/ })).toBeVisible()

    await page.goto("/portal/admin/timesheets")
    await expect(page.getByRole("link", { name: "Export for Xero" })).toBeVisible()
    const xeroHours = await request.get("/api/portal/admin/xero")
    expect(xeroHours.status()).toBe(200)
    expect((await xeroHours.text()).split("\n")[0]).toBe("employee,date,start,finish,break,hours")
    expect(xeroHours.headers()["content-disposition"] || "").toContain("ms-workforce-timesheets.csv")

    await page.goto("/portal/admin/invoices?week=" + encodeURIComponent(week))
    await expect(page.getByRole("heading", { name: "Draft invoices" })).toBeVisible()
    const createDrafts = page.getByRole("button", { name: "Create draft invoices" })
    if (await createDrafts.isEnabled()) {
      await createDrafts.click()
      await expect(page.getByText("DRAFT").first()).toBeVisible()
    }
    const invoiceCsv = await request.get("/api/portal/admin/invoices/csv?week=" + encodeURIComponent(week))
    expect(invoiceCsv.status()).toBe(200)
    expect(await invoiceCsv.text()).toContain("GST on Income")

    await page.goto("/portal/admin/payroll?week=" + encodeURIComponent(week))
    await expect(page.getByRole("heading", { name: "Payroll summary" })).toBeVisible()
    await expect(page.getByText("Check figure only")).toBeVisible()
    const generate = page.getByRole("button", { name: "Generate payroll export" })
    if (await generate.isVisible()) {
      await generate.click()
      await expect(page.getByRole("link", { name: "Download payroll summary CSV" })).toBeVisible()
    }
    const payrollCsv = await request.get("/api/portal/admin/payroll/csv?week=" + encodeURIComponent(week))
    expect(payrollCsv.status()).toBe(200)
    const payrollText = await payrollCsv.text()
    expect(payrollText.split("\n")[0]).toBe(
      "payroll_export_id,pay_week_start,pay_week_end,pay_day,worker_id,worker_name,work_date,day,start,finish,break_minutes,hours_worked,hours_paid,minimum_4h_applied,fares_day,day_type,flag,pay_rate_snapshot,gross_pay_check,fares_amount,super_check,timesheet_id,ordinary_hours,overtime_first_hours,overtime_after_hours,penalty_hours,meal_allowance,lafha_amount,vehicle_amount",
    )
    expect(payrollText).not.toMatch(/charge_rate|margin|tfn|bank/i)

    await page.goto("/portal/admin/reports?week=" + encodeURIComponent(week))
    await expect(page.getByRole("heading", { name: "Margin and hours" })).toBeVisible()
    await expect(page.getByText("Direct margin (overheads not deducted)").first()).toBeVisible()
    await expect(page.getByText("GST is never counted as income.")).toBeVisible()
    await expect(page.getByTestId("archive-card")).toBeVisible()

    const archive = await request.get("/api/portal/admin/archive?week=" + encodeURIComponent(week))
    expect(archive.status()).toBe(200)
    expect(archive.headers()["content-type"] || "").toContain("zip")
    const zip = Buffer.from(await archive.body())
    expect(zip.subarray(0, 2).toString()).toBe("PK")
    expect(zip.includes(Buffer.from("SHA256SUMS.txt"))).toBe(true)
    expect(zip.includes(Buffer.from("timesheets.json"))).toBe(true)
  })
})

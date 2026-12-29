import { test, expect } from "@playwright/test"

test.describe("signed-out invoice screens", () => {
  test("signed-out visitors cannot open draft invoices, missed timesheets or the new APIs", async ({ page, request }) => {
    await page.goto("/portal/admin/invoices")
    await expect(page).toHaveURL(/\/portal\/login/)
    await page.goto("/portal/admin/timesheets/missed")
    await expect(page).toHaveURL(/\/portal\/login/)
    expect((await request.get("/api/portal/admin/invoices")).status()).toBe(401)
    expect((await request.get("/api/portal/admin/invoices/csv")).status()).toBe(401)
    expect((await request.post("/api/portal/admin/timesheets/missed", { data: {} })).status()).toBe(401)
    expect((await request.get("/api/portal/admin/xero")).status()).toBe(401)
  })
})

test.describe("admin invoices", () => {
  test.use({ storageState: "e2e/.auth/admin.json" })

  test("admin can open missed timesheets and draft invoices, and Hours still exports for Xero", async ({ page }) => {
    await page.goto("/portal/admin/timesheets")
    await expect(page.getByRole("link", { name: "Export for Xero" })).toBeVisible()
    await page.goto("/portal/admin/timesheets/missed")
    await expect(page.getByRole("heading", { name: "Missed timesheet" })).toBeVisible()
    await expect(page.getByTestId("missed-timesheet-form")).toBeVisible()
    await page.goto("/portal/admin/invoices")
    await expect(page.getByRole("heading", { name: "Draft invoices" })).toBeVisible()
    await expect(page.getByText("This tool prepares DRAFT invoices only")).toBeVisible()
    await expect(page.getByRole("button", { name: "Create draft invoices" })).toBeVisible()
  })
})

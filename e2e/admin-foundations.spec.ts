import { test, expect } from "@playwright/test"

test.describe("signed-out admin foundations", () => {
  test("signed-out visitors cannot open the new admin screens or APIs", async ({ page, request }) => {
    await page.goto("/portal/admin/rates")
    await expect(page).toHaveURL(/\/portal\/login/)
    await page.goto("/portal/admin/rate-cards")
    await expect(page).toHaveURL(/\/portal\/login/)
    await page.goto("/portal/admin/invoices")
    await expect(page).toHaveURL(/\/portal\/login/)
    await page.goto("/portal/admin/timesheets/missed")
    await expect(page).toHaveURL(/\/portal\/login/)
    const cards = await request.get("/api/portal/admin/rate-cards")
    expect(cards.status()).toBe(401)
    const builders = await request.get("/api/portal/admin/builders")
    expect(builders.status()).toBe(401)
    const placements = await request.get("/api/portal/admin/placements")
    expect(placements.status()).toBe(401)
    const xero = await request.get("/api/portal/admin/xero")
    expect(xero.status()).toBe(401)
  })
})

test.describe("admin foundations", () => {
  test.use({ storageState: "e2e/.auth/admin.json" })

  test("admin can open the calculator, rate cards and timesheet history", async ({ page }) => {
    await page.goto("/portal/admin/rates")
    await expect(page.getByRole("heading", { name: "Charge rate calculator" })).toBeVisible()
    await expect(page.getByText("Insurance on hourly pay plus fares plus super.")).toBeVisible()
    await page.goto("/portal/admin/rate-cards")
    await expect(page.getByRole("heading", { level: 1, name: "Rate cards" })).toBeVisible()
    await expect(page.getByRole("paragraph").filter({ hasText: /^Example Build Co$/ })).toBeVisible()
    await expect(page.getByText("From 1 Jan 2026").first()).toBeVisible()
    await page.goto("/portal/timesheet/ts-sam-yest")
    await expect(page.getByTestId("rate-snapshot")).toBeVisible()
    await expect(page.getByTestId("original-signed")).toBeVisible()
    await expect(page.getByTestId("rate-snapshot")).not.toContainText(/\d{4}-\d{2}-\d{2}T/)
    await expect(page.getByTestId("rate-snapshot")).toContainText(/AEDT|AEST/)
    await expect(page.getByRole("link", { name: "Export for Xero" })).toHaveCount(0)
    await page.goto("/portal/admin/timesheets")
    await expect(page.getByRole("link", { name: "Export for Xero" })).toBeVisible()
  })
})

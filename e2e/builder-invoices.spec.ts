import { test, expect } from "@playwright/test"

test.describe("builder A invoices", () => {
  test.use({ storageState: "e2e/.auth/builder-a.json" })

  test("builder A sees own invoices and cannot open builder B @smoke", async ({ page }) => {
    await page.goto("/portal/builder/invoices")
    await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible()
    await expect(page.getByTestId("builder-invoices")).toBeVisible()
    await expect(page.getByText("Parramatta")).toBeVisible()
    await expect(page.getByText("Harbour Homes")).toHaveCount(0)
    await expect(page.getByText("Priya Shah")).toHaveCount(0)
    await expect(page.getByText("$42")).toHaveCount(0)
    await page.goto("/portal/builder/invoices/inv-example-ot")
    await expect(page.getByTestId("builder-invoice-detail")).toBeVisible()
    await expect(page.getByText("Overtime 175%")).toBeVisible()
    await expect(page.getByText("Meal allowance").first()).toBeVisible()
    await expect(page.getByRole("link", { name: "Download PDF" })).toBeVisible()
    const pdf = await page.request.get("/api/portal/builder/invoices/inv-example-ot/pdf")
    expect(pdf.status()).toBe(200)
    expect(pdf.headers()["content-type"]).toContain("application/pdf")
    const guessed = await page.goto("/portal/builder/invoices/inv-harbour-week")
    expect(guessed?.status()).toBe(404)
    const api = await page.request.get("/api/portal/builder/invoices/inv-harbour-week")
    expect(api.status()).toBe(404)
    const stolenPdf = await page.request.get("/api/portal/builder/invoices/inv-harbour-week/pdf")
    expect(stolenPdf.status()).toBe(404)
  })

  test("builder A can check hours on a draft invoice line", async ({ page }) => {
    await page.goto("/portal/builder/invoices/inv-example-ot")
    await page.getByRole("button", { name: "Check hours" }).first().click()
    await expect(page.getByText("What doesn't look right?")).toBeVisible()
    const note = "Please check the overtime hours on this line " + Date.now()
    await page.getByLabel("What doesn't look right?").fill(note)
    await page.getByRole("button", { name: "Send" }).click()
    await expect(page.getByTestId("builder-hours-check-thanks")).toBeVisible()
    await expect(page.getByText("Thanks, we'll get back to you before the invoice is sent on Monday.")).toBeVisible()
    await expect(page.getByTestId("builder-invoice-queries")).toBeVisible()
    await expect(page.getByText(note)).toBeVisible()
  })
})

test.describe("builder B invoices", () => {
  test.use({ storageState: "e2e/.auth/builder-b.json" })

  test("builder B cannot see builder A invoices", async ({ page }) => {
    await page.goto("/portal/builder/invoices")
    await expect(page.getByText("Artarmon")).toBeVisible()
    await expect(page.getByText("Parramatta")).toHaveCount(0)
    const guessed = await page.goto("/portal/builder/invoices/inv-example-ot")
    expect(guessed?.status()).toBe(404)
  })
})

test.describe("admin issue invoice", () => {
  test.use({ storageState: "e2e/.auth/admin.json" })

  test("admin can open mark as issued on a draft invoice", async ({ page }) => {
    await page.goto("/portal/admin/invoices/inv-example-ot")
    await expect(page.getByTestId("admin-mark-issued")).toBeVisible()
    await expect(page.getByLabel("Xero invoice number")).toBeVisible()
    await expect(page.getByLabel("Issue date")).toBeVisible()
    await expect(page.getByLabel("Due date")).toBeVisible()
    await expect(page.getByRole("link", { name: "Download PDF" })).toBeVisible()
  })
})

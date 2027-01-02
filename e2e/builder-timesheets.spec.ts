import { test, expect } from "@playwright/test"

test.describe("builder A signed timesheets", () => {
  test.use({ storageState: "e2e/.auth/builder-a.json" })

  test("builder A sees own signed timesheets and cannot open builder B @smoke", async ({ page }) => {
    await page.goto("/portal/builder/timesheets")
    await expect(page.getByRole("heading", { name: "Signed timesheets" })).toBeVisible()
    await expect(page.getByText("Sam L.")).toBeVisible()
    await expect(page.getByText("Jordan B.")).toHaveCount(0)
    await expect(page.getByText("Sam Lee")).toHaveCount(0)
    await expect(page.getByText("$42")).toHaveCount(0)
    await page.goto("/portal/builder/timesheets/ts-sam-yest")
    await expect(page.getByTestId("builder-signature")).toBeVisible()
    await expect(page.getByText("Pat Riley")).toBeVisible()
    const guessed = await page.goto("/portal/builder/timesheets/ts-jordan-week")
    expect(guessed?.status()).toBe(404)
    const api = await page.request.get("/api/portal/builder/timesheets/ts-jordan-week")
    expect(api.status()).toBe(404)
  })
})

test.describe("builder B signed timesheets", () => {
  test.use({ storageState: "e2e/.auth/builder-b.json" })

  test("builder B cannot see builder A timesheets", async ({ page }) => {
    await page.goto("/portal/builder/timesheets")
    await expect(page.getByText("Jordan B.")).toBeVisible()
    await expect(page.getByText("Sam L.")).toHaveCount(0)
    const guessed = await page.goto("/portal/builder/timesheets/ts-sam-yest")
    expect(guessed?.status()).toBe(404)
  })
})

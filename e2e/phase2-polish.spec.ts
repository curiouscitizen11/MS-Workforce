import { test, expect } from "@playwright/test"
import { payRunWeek, weekContaining } from "../lib/portal/pay"
import { addDays, sydneyToday } from "../lib/portal/dates"

async function ensureDraftInvoice(page: import("@playwright/test").Page) {
  const listed = await page.request.get("/api/portal/admin/invoices")
  expect(listed.status()).toBe(200)
  const body = (await listed.json()) as { drafts: { id: string; draftNumber: string; status: string }[] }
  const live = body.drafts.find((draft) => draft.status !== "void")
  if (live) return live
  const weeks = [payRunWeek(new Date()).label, weekContaining(sydneyToday()).label, weekContaining(addDays(sydneyToday(), -1)).label]
  for (const payWeek of Array.from(new Set(weeks))) {
    const created = await page.request.post("/api/portal/admin/invoices", { data: { payWeek } })
    if (created.ok()) {
      const payload = (await created.json()) as { drafts: { id: string; draftNumber: string; status: string }[] }
      if (payload.drafts[0]) return payload.drafts[0]
    }
  }
  throw new Error("Could not create a draft invoice for the PDF download check.")
}

test.describe("signed-out PDF protection", () => {
  test("signed-out visitors cannot download a draft invoice PDF", async ({ request }) => {
    const response = await request.get("/api/portal/admin/invoices/inv-missing/pdf")
    expect(response.status()).toBe(401)
    expect(await response.text()).not.toContain("%PDF-")
  })
})

test.describe("worker PDF protection and phone polish", () => {
  test.use({ storageState: "e2e/.auth/worker.json" })

  test("a worker cannot download a draft invoice PDF", async ({ request }) => {
    const response = await request.get("/api/portal/admin/invoices/inv-missing/pdf")
    expect(response.status()).toBe(403)
    expect(await response.text()).not.toContain("%PDF-")
  })

  test("worker can tap No break (0 min) and open My Shifts", async ({ page }) => {
    await page.goto("/portal/timesheet")
    const presets = page.getByTestId("break-presets")
    await expect(presets.getByRole("button", { name: "No break (0 min)" })).toBeVisible()
    await expect(presets.getByRole("button", { name: "30 min", exact: true })).toBeVisible()
    await expect(presets.getByRole("button", { name: "45 min" })).toHaveCount(0)
    await expect(presets.getByRole("button", { name: "60 min" })).toHaveCount(0)
    await page.getByRole("button", { name: "No break (0 min)" }).click()
    await expect(page.getByTestId("work-through")).toBeVisible()
    await expect(page.getByText("I chose to work through my meal break; I was not asked to")).toBeVisible()
    await expect(page.getByText("The builder/site required me to work through my meal break")).toBeVisible()
    const breakChip = page.getByTestId("hours-line").getByRole("button", { name: "Break None" })
    await expect(breakChip).toHaveCount(1)
    await expect(page.getByTestId("paid-hours").filter({ hasText: "8.5 hours" })).toHaveCount(1)
    await page.goto("/portal/my-shifts")
    await expect(page.getByRole("heading", { name: "My Shifts" })).toBeVisible()
    await expect(page.getByTestId("my-shifts-list")).toBeVisible()
    await expect(page.getByText("Brookvale")).toBeVisible()
    await expect(page.getByText(/Approved \d{1,2} \w{3} \d{4}/)).toBeVisible()
    await expect(page.getByText("8.0 hours")).toBeVisible()
    await expect(page.getByText(/charge rate|margin|invoice/i)).toHaveCount(0)
    await expect(page.getByText("Priya")).toHaveCount(0)
    await expect(page.getByText("Parramatta")).toHaveCount(0)
  })
})

test.describe("admin PDF download", () => {
  test.use({ storageState: "e2e/.auth/admin.json" })

  test("admin can download a valid PDF draft invoice", async ({ page }) => {
    const draft = await ensureDraftInvoice(page)
    await page.goto("/portal/admin/invoices")
    await expect(page.getByRole("link", { name: "Download PDF" }).first()).toBeVisible()
    const response = await page.request.get("/api/portal/admin/invoices/" + draft.id + "/pdf")
    expect(response.status()).toBe(200)
    expect(response.headers()["content-type"]).toContain("application/pdf")
    expect(response.headers()["content-disposition"]).toContain("MS-Workforce-Invoice-" + draft.draftNumber + ".pdf")
    const bytes = Buffer.from(await response.body())
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-")
    await page.goto("/portal/admin/invoices/" + draft.id)
    await expect(page.getByRole("link", { name: "Download PDF" })).toBeVisible()
    await expect(page.getByRole("link", { name: "Download Xero invoice CSV" })).toBeVisible()
  })
})

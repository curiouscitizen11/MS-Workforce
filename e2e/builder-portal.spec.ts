import { test, expect } from "@playwright/test"

test.describe("builder login page", () => {
  test("shows the builder login form @smoke", async ({ page }) => {
    await page.goto("/portal/builder/login")
    await expect(page.getByRole("heading", { name: "Use your email" })).toBeVisible()
    await expect(page.getByRole("button", { name: /Alex Chen/ })).toBeVisible()
    await expect(page.getByRole("button", { name: /Jordan Hale/ })).toBeVisible()
    await expect(page.getByRole("button", { name: "Send code" })).toBeVisible()
  })
})

test.describe("builder A isolation", () => {
  test.use({ storageState: "e2e/.auth/builder-a.json" })

  test("builder A sees own placements and cannot open builder B @smoke", async ({ page }) => {
    await page.goto("/portal/builder")
    await expect(page.getByRole("heading", { name: "Example Build Co" })).toBeVisible()
    await expect(page.getByRole("link", { name: /Sam L\. Labourer Brookvale/ })).toBeVisible()
    await expect(page.getByText("Harbour Homes")).toHaveCount(0)
    await expect(page.locator('a[href="/portal/builder/placements/place-p-2026-031"]')).toHaveCount(0)
    await expect(page.getByText("Sam Lee")).toHaveCount(0)
    await expect(page.getByText("See rate card")).toHaveCount(0)
    await expect(page.getByText("$42")).toHaveCount(0)
    await expect(page.getByText("0400")).toHaveCount(0)

    await page.goto("/portal/builder/placements/place-p-2026-017")
    await expect(page.getByRole("heading", { name: "Sam L." })).toBeVisible()

    const guessedPage = await page.goto("/portal/builder/placements/place-p-2026-031")
    expect(guessedPage?.status()).toBe(404)
    await expect(page.getByRole("heading", { name: "Jordan B." })).toHaveCount(0)
    await expect(page.getByText("P-2026-031")).toHaveCount(0)
    const endedPage = await page.goto("/portal/builder/placements/place-p-2026-022")
    expect(endedPage?.status()).toBe(404)

    const guessed = await page.request.get("/api/portal/builder/placements/place-p-2026-031")
    expect(guessed.status()).toBe(404)
    const ended = await page.request.get("/api/portal/builder/placements/place-p-2026-022")
    expect(ended.status()).toBe(404)
    const own = await page.request.get("/api/portal/builder/placements/place-p-2026-017")
    expect(own.status()).toBe(200)
    const list = await page.request.get("/api/portal/builder/placements")
    expect(list.status()).toBe(200)
    const body = (await list.json()) as { placements: { id: string }[] }
    expect(body.placements.some((row) => row.id === "place-p-2026-031")).toBe(false)

    const adminApi = await page.request.get("/api/portal/admin/placements")
    expect(adminApi.status()).toBe(401)
  })
})

test.describe("builder B isolation", () => {
  test.use({ storageState: "e2e/.auth/builder-b.json" })

  test("builder B cannot see builder A placements", async ({ page }) => {
    await page.goto("/portal/builder")
    await expect(page.getByRole("heading", { name: "Harbour Homes" })).toBeVisible()
    await expect(page.getByText("Jordan B.")).toBeVisible()
    await expect(page.getByText("Example Build Co")).toHaveCount(0)
    await expect(page.getByText("Sam L.")).toHaveCount(0)
    const guessedPage = await page.goto("/portal/builder/placements/place-p-2026-017")
    expect(guessedPage?.status()).toBe(404)
    await expect(page.getByText("Sam L.")).toHaveCount(0)
    const guessed = await page.request.get("/api/portal/builder/placements/place-p-2026-017")
    expect(guessed.status()).toBe(404)
  })
})

test.describe("signed-out builder pages", () => {
  test("signed-out visitors cannot open builder pages or APIs", async ({ page, request }) => {
    await page.goto("/portal/builder")
    await expect(page).toHaveURL(/\/portal\/builder\/login/)
    const list = await request.get("/api/portal/builder/placements")
    expect(list.status()).toBe(401)
  })
})

test.describe("admin builder logins", () => {
  test.use({ storageState: "e2e/.auth/admin.json" })

  test("admin can open builder logins", async ({ page }) => {
    await page.goto("/portal/admin/builder-logins")
    await expect(page.getByRole("heading", { level: 1, name: "Builder logins" })).toBeVisible()
    await expect(page.getByText("alex.chen@example.com")).toBeVisible()
    await expect(page.getByText("jordan.hale@example.com")).toBeVisible()
  })
})

import { test, expect, type Page } from "@playwright/test"
import { bookingSlot, flowEmail, flowMobile, formAlert, readDemoCode } from "./login"

async function drawSignature(page: Page, pad: ReturnType<Page["getByLabel"]>) {
  // The site scrolls smoothly. On iPhone the pad starts under the bottom bar, so wait until it is clear.
  await pad.evaluate((node) => node.scrollIntoView({ block: "center", inline: "center", behavior: "instant" }))
  await expect.poll(async () => padIsClear(page, pad)).toBe(true)
  const box = await pad.boundingBox()
  if (!box) throw new Error("signature pad")
  const startX = box.x + 8
  const startY = box.y + 16
  const endX = box.x + Math.max(24, Math.min(72, box.width - 8))
  const endY = box.y + Math.max(28, Math.min(48, box.height - 8))
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await page.mouse.move(endX, endY, { steps: 12 })
  await page.mouse.up()
}

async function padIsClear(page: Page, pad: ReturnType<Page["getByLabel"]>) {
  const box = await pad.boundingBox()
  if (!box || box.width < 40 || box.height < 40) return false
  const nav = page.locator(".portal-nav")
  const navBox = (await nav.count()) ? await nav.boundingBox() : null
  const bottom = navBox ? navBox.y : box.y + box.height
  return box.y >= 56 && box.y + 48 <= bottom
}

/** A calendar day in Sydney, offset from today. Book labour rejects any start before today. */
function sydneyDay(offset: number) {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Australia/Sydney",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date())
  const [year, month, day] = today.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10)
}

test.describe("demo flows", { tag: "@smoke" }, () => {
  test.beforeEach(({}, info) => {
    test.skip(info.project.name === "desktop", "desktop checks layout; the flows run on phone, Android, Safari and Firefox")
  })

  test("join shows a demo code, rejects a wrong code, and accepts the right one", async ({ page }) => {
    await page.goto("/portal/join")
    await expect(page.getByRole("heading", { name: "Join MS Workforce" })).toBeVisible()
    await expect(page.getByText("Takes about 2 minutes.")).toBeVisible()
    await page.getByLabel("Full name").fill("Ava Nguyen")
    const email = flowEmail(test.info().project.name)
    await page.getByLabel("Mobile").fill(flowMobile(test.info().project.name))
    await page.getByLabel("Email", { exact: true }).fill(email)
    await page.getByLabel("Confirm email").fill(email)
    await page.getByLabel("Suburb").fill("Manly")
    await page.getByLabel("Postcode").fill("2095")
    await page.getByRole("button", { name: "General labourer" }).click()
    await page.getByRole("checkbox", { name: /privacy/i }).check()
    await page.getByRole("button", { name: "Send code" }).click()
    const code = await readDemoCode(page)
    await page.getByLabel("6-digit code").fill("000000")
    await page.getByRole("button", { name: "Check code" }).click()
    await expect(formAlert(page)).toContainText(/not right/i)
    await expect(page.getByRole("button", { name: /Send again/ })).toBeVisible()
    await page.getByLabel("6-digit code").fill(code)
    await page.getByRole("button", { name: "Check code" }).click()
    await page.waitForURL((url) => !url.pathname.endsWith("/join"))
  })

  test("login rejects a wrong code and accepts the demo code", async ({ page }) => {
    await page.goto("/portal/login")
    await page.getByLabel("Email").fill(flowEmail(test.info().project.name))
    await page.getByRole("button", { name: "Send code" }).click()
    const code = await readDemoCode(page)
    await expect(page.getByRole("button", { name: /Send again/ })).toBeVisible()
    await page.locator("#code").fill("000000")
    await expect(formAlert(page)).toContainText(/not right/i)
    await page.locator("#code").fill(code)
    await page.waitForURL("**/portal")
  })

  test("book labour rejects an end date before the start and accepts a typed role", async ({ page }) => {
    await page.goto("/portal/book-labour")
    const slot = bookingSlot(test.info().project.name)
    await page.getByLabel("Company name").fill("Client " + slot + " Build")
    await page.getByLabel("Your name").fill("Client Contact")
    await page.getByLabel("Phone").fill("0299991111")
    await page.getByLabel("Email").fill("msworkforce.ops+client" + slot + "@mail.grokbot.com")
    await page.getByLabel("Site address").fill("12 Harbour Street")
    await page.getByLabel("Suburb").fill("Manly")
    await page.locator("#roles").fill("2 general labourers for a strip-out")
    await page.getByLabel("How many workers?").fill("2")
    await page.locator("#start-date").fill("2020-01-01")
    await page.locator("#end-date").fill("2020-01-02")
    await page.getByLabel("Shift and start time").fill("Day shift, 7:00 am")
    await page.waitForTimeout(3200)
    await page.getByRole("button", { name: "Send request" }).click()
    await expect(formAlert(page)).toContainText(/today or later/i)
    await page.locator("#start-date").fill(sydneyDay(10))
    await page.locator("#end-date").fill(sydneyDay(3))
    await page.getByRole("button", { name: "Send request" }).click()
    await expect(formAlert(page)).toContainText(/end date/i)
    await page.locator("#end-date").fill(sydneyDay(12))
    await page.getByRole("button", { name: "Send request" }).click()
    const thanks = page.getByText(/we've got your request/i)
    await expect(thanks).toBeVisible()
    await expect(thanks).toContainText("Replies within one business hour, Mon–Fri, 6am–5pm.")
  })

  test.describe("signed in as Sam", () => {
    test.use({ storageState: "e2e/.auth/worker.json" })

  test("timesheet confirm, sign, clear and edit hours", async ({ page }) => {
    await page.goto("/portal/timesheet")
    const note = "Carried materials"
    // iPhone WebKit can finish hydrating after an early fill and put the empty state back.
    await expect(async () => {
      await page.locator("#work-done").fill(note)
      await expect(page.getByText(note.length + "/200")).toBeVisible()
    }).toPass()
    await page.getByRole("button", { name: "No", exact: true }).click()
    await page.getByRole("button", { name: "Confirm hours" }).click()
    await expect(page.getByTestId("signature-section")).toBeVisible()
    await page.locator("#sup-name").fill("Pat Riley")
    await page.locator("#sup-email").fill("msworkforce.ops+client2@mail.grokbot.com")
    await page.getByRole("checkbox", { name: /checked these hours/i }).check()
    const pad = page.getByLabel("Signature")
    await drawSignature(page, pad)
    await page.getByRole("button", { name: "Clear" }).click()
    await page.getByRole("button", { name: "Confirm signature" }).click()
    await expect(formAlert(page)).toContainText(/sign/i)
    await drawSignature(page, pad)
    await page.getByRole("button", { name: "Confirm signature" }).click()
    await expect(page.getByTestId("signature-locked")).toBeVisible()
    await page.getByRole("button", { name: "Edit hours" }).click()
    await expect(page.getByRole("button", { name: "Confirm hours" })).toBeVisible()
    await expect(page.getByTestId("signature-section")).toHaveCount(0)
    await expect(page.getByTestId("submit-timesheet")).toBeDisabled()
  })

  test("ticket photo upload accepts a png and a heic and rejects a gif and a huge file", async ({ page }) => {
    await page.goto("/portal/tickets")
    await page.getByRole("button", { name: /Work at heights/ }).click()
    const front = page.locator("#photo-front-work-at-heights")
    await front.setInputFiles({ name: "card.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a", "ascii") })
    await expect(formAlert(page)).toContainText(/JPG, PNG or HEIC/)
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      "base64",
    )
    await front.setInputFiles({ name: "card.png", mimeType: "image/png", buffer: png })
    await expect(page.getByText("Front saved")).toBeVisible()
    const heic = Buffer.alloc(32, 0)
    heic.write("ftypheic", 4, "ascii")
    await Promise.all([
      page.waitForResponse((res) => res.request().method() === "POST"),
      front.setInputFiles({ name: "card.heic", mimeType: "image/heic", buffer: heic }),
    ])
    await expect(formAlert(page)).toHaveCount(0)
    const big = Buffer.alloc(8 * 1024 * 1024 + 16)
    big.write("ftypheic", 4, "ascii")
    await page.locator("#photo-back-work-at-heights").setInputFiles({
      name: "big.heic",
      mimeType: "image/heic",
      buffer: big,
    })
    await expect(formAlert(page)).toContainText(/8 MB/)
  })
  })

  test.describe("admin code", () => {
    test.use({ storageState: "e2e/.auth/admin-pending.json" })

  test("admin login rejects a bad authenticator code", async ({ page }) => {
    await page.goto("/portal/login/admin")
    await page.locator("#admin-code").fill("000000")
    await page.getByRole("button", { name: "Continue" }).click()
    await expect(formAlert(page)).toContainText(/not right/i)
    await page.locator("#admin-code").fill(await readDemoCode(page))
    await page.getByRole("button", { name: "Continue" }).click()
    await page.waitForURL("**/portal/admin")
  })
  })

  test("blank required fields stay on the form", async ({ page }) => {
    await page.goto("/portal/join")
    const name = page.getByLabel("Full name")
    await page.getByRole("button", { name: "Send code" }).click()
    await expect(name).toBeVisible()
    await expect(formAlert(page)).toContainText(/Check the form and try again/)
  })
})

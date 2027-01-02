import { test } from "@playwright/test"
import { mkdirSync } from "fs"
import path from "path"
import { loginWithDemo, readDemoCode } from "./login"

const dir = "e2e/.auth"

test("sign in as the demo worker once", async ({ page }) => {
  mkdirSync(dir, { recursive: true })
  await loginWithDemo(page, /Sam Lee/)
  await page.waitForURL("**/portal")
  await page.context().storageState({ path: path.join(dir, "worker.json") })
})

test("sign in as the demo admin once", async ({ page }) => {
  mkdirSync(dir, { recursive: true })
  await loginWithDemo(page, /Marek/)
  await page.waitForURL("**/portal/login/admin")
  await page.context().storageState({ path: path.join(dir, "admin-pending.json") })
  const shots = process.env.E2E_ARTIFACTS
  if (shots) {
    const folder = path.join(shots, "admin-code")
    mkdirSync(folder, { recursive: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: path.join(folder, "phone.png"), fullPage: true })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.screenshot({ path: path.join(folder, "desktop.png"), fullPage: true })
  }
  await page.locator("#admin-code").fill(await readDemoCode(page))
  await page.getByRole("button", { name: "Continue" }).click()
  await page.waitForURL("**/portal/admin")
  await page.context().storageState({ path: path.join(dir, "admin.json") })
})

async function loginBuilder(page: import("@playwright/test").Page, who: RegExp) {
  await page.goto("/portal/builder/login")
  await page.getByRole("button", { name: who }).click()
  await page.getByRole("button", { name: "Send code" }).click()
  await page.locator("#code").fill(await readDemoCode(page))
  await page.waitForURL("**/portal/builder")
}

test("sign in as the demo builder A once", async ({ page }) => {
  mkdirSync(dir, { recursive: true })
  await loginBuilder(page, /Alex Chen/)
  await page.context().storageState({ path: path.join(dir, "builder-a.json") })
})

test("sign in as the demo builder B once", async ({ page }) => {
  mkdirSync(dir, { recursive: true })
  await loginBuilder(page, /Jordan Hale/)
  await page.context().storageState({ path: path.join(dir, "builder-b.json") })
})

import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const cookieJar = { value: "" }

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "msw_portal" && cookieJar.value ? { value: cookieJar.value } : undefined),
  }),
  headers: async () => ({
    get: () => null,
  }),
}))

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error("REDIRECT:" + path)
  },
}))

import AdminRatesPage from "@/app/portal/admin/rates/page"
import { EXAMPLE_RATE_BANNER } from "@/lib/portal/rate-calculator"
import { sessionCookieValue } from "@/lib/portal/session"
import { resetMemoryStoreForTests } from "@/lib/portal/store"
import type { Session } from "@/lib/portal/types"

function session(workerId: string, role: "worker" | "admin"): Session {
  return {
    id: "ses-" + workerId,
    workerId,
    role,
    createdAt: "2026-12-19T00:00:00.000Z",
    expiresAt: "2027-12-19T00:00:00.000Z",
  }
}

describe("admin rates page protection", () => {
  beforeEach(() => {
    cookieJar.value = ""
    resetMemoryStoreForTests()
    vi.stubEnv("PORTAL_MODE", "mock")
    vi.stubEnv("ADMIN_RATE_CONFIG_JSON", "")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    resetMemoryStoreForTests()
  })

  it("sends a signed-out visitor to login and does not render calculator figures", async () => {
    await expect(AdminRatesPage()).rejects.toThrow("REDIRECT:/portal/login")
  })

  it("sends a signed-in worker to the worker home", async () => {
    cookieJar.value = sessionCookieValue(session("w-sam", "worker"))
    await expect(AdminRatesPage()).rejects.toThrow("REDIRECT:/portal")
  })

  it("lets a signed-in admin open the calculator with example data when the private setting is blank", async () => {
    cookieJar.value = sessionCookieValue(session("w-mav", "admin"))
    const html = renderToStaticMarkup(await AdminRatesPage())
    expect(html).toContain("Charge rate calculator")
    expect(html).toContain(EXAMPLE_RATE_BANNER)
    expect(html).toContain("Example labourer")
    expect(html).toContain("True cost /hr")
    expect(html).toContain("Cost breakdown")
    expect(html).not.toContain("Pty Ltd")
  })

  it("does not put a private env payload into the admin page when the setting is unset", async () => {
    cookieJar.value = sessionCookieValue(session("w-mav", "admin"))
    vi.stubEnv("ADMIN_RATE_CONFIG_JSON", "")
    const html = renderToStaticMarkup(await AdminRatesPage())
    expect(html).toContain(EXAMPLE_RATE_BANNER)
    expect(html).not.toContain("live-secret-role")
  })
})

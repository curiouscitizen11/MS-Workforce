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
  useRouter: () => ({ refresh: () => undefined, push: () => undefined }),
}))

import AdminRateCardsPage from "@/app/portal/admin/rate-cards/page"
import { GET as getBuilders } from "@/app/api/portal/admin/builders/route"
import { GET as getPlacements } from "@/app/api/portal/admin/placements/route"
import { GET as getRateCards, POST as postRateCards } from "@/app/api/portal/admin/rate-cards/route"
import { GET as getRateCard } from "@/app/api/portal/admin/rate-cards/[id]/route"
import { POST as postSiteContact } from "@/app/api/portal/admin/timesheets/[id]/site-contact/route"
import { GET as getXero } from "@/app/api/portal/admin/xero/route"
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

describe("rate card and timesheet admin protection", () => {
  beforeEach(() => {
    cookieJar.value = ""
    resetMemoryStoreForTests()
    vi.stubEnv("PORTAL_MODE", "mock")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    resetMemoryStoreForTests()
  })

  it("sends a signed-out visitor away from the rate cards page", async () => {
    await expect(AdminRateCardsPage()).rejects.toThrow("REDIRECT:/portal/login")
  })

  it("sends a signed-in worker away from the rate cards page", async () => {
    cookieJar.value = sessionCookieValue(session("w-sam", "worker"))
    await expect(AdminRateCardsPage()).rejects.toThrow("REDIRECT:/portal")
  })

  it("lets a signed-in admin open rate cards", async () => {
    cookieJar.value = sessionCookieValue(session("w-mav", "admin"))
    const html = renderToStaticMarkup(await AdminRateCardsPage())
    expect(html).toContain("Rate cards")
    expect(html).toContain("Example Build Co")
    expect(html).not.toContain("Pty Ltd")
  })

  it("rejects signed-out and worker calls to the new admin APIs", async () => {
    const signedOut = await Promise.all([
      getBuilders(),
      getPlacements(),
      getRateCards(),
      getRateCard(new Request("http://localhost/api"), { params: Promise.resolve({ id: "rate-place-017" }) }),
      postRateCards(new Request("http://localhost/api", { method: "POST", body: "{}" })),
      postSiteContact(new Request("http://localhost/api", { method: "POST", body: JSON.stringify({ status: "confirmed" }) }), {
        params: Promise.resolve({ id: "ts-sam-yest" }),
      }),
      getXero(),
    ])
    for (const response of signedOut) expect(response.status).toBe(401)

    cookieJar.value = sessionCookieValue(session("w-sam", "worker"))
    const worker = await getRateCards()
    expect(worker.status).toBe(401)
  })

  it("lets a signed-in admin read rate cards and keeps the Xero export available", async () => {
    cookieJar.value = sessionCookieValue(session("w-mav", "admin"))
    const cards = await getRateCards()
    expect(cards.status).toBe(200)
    const body = (await cards.json()) as { rateCards: Array<{ id: string }> }
    expect(body.rateCards.some((card) => card.id === "rate-place-017")).toBe(true)
    const xero = await getXero()
    expect(xero.status).toBe(200)
    expect(await xero.text()).toContain("employee,date,start,finish,break,hours")
  })
})

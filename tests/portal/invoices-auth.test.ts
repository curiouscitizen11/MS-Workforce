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
  notFound: () => {
    throw new Error("NOT_FOUND")
  },
}))

import AdminInvoicesPage from "@/app/portal/admin/invoices/page"
import MissedTimesheetPage from "@/app/portal/admin/timesheets/missed/page"
import { GET as getInvoices, POST as postInvoices } from "@/app/api/portal/admin/invoices/route"
import { GET as getWeekCsv } from "@/app/api/portal/admin/invoices/csv/route"
import { GET as getDraftCsv } from "@/app/api/portal/admin/invoices/[id]/csv/route"
import { POST as postVoid } from "@/app/api/portal/admin/invoices/[id]/void/route"
import { POST as postMissed } from "@/app/api/portal/admin/timesheets/missed/route"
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

describe("draft invoice and missed timesheet protection", () => {
  beforeEach(() => {
    cookieJar.value = ""
    resetMemoryStoreForTests()
    vi.stubEnv("PORTAL_MODE", "mock")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    resetMemoryStoreForTests()
  })

  it("sends a signed-out visitor away from the new admin screens", async () => {
    await expect(AdminInvoicesPage({ searchParams: {} })).rejects.toThrow("REDIRECT:/portal/login")
    await expect(MissedTimesheetPage()).rejects.toThrow("REDIRECT:/portal/login")
  })

  it("sends a signed-in worker away from the new admin screens", async () => {
    cookieJar.value = sessionCookieValue(session("w-sam", "worker"))
    await expect(AdminInvoicesPage({ searchParams: {} })).rejects.toThrow("REDIRECT:/portal")
    await expect(MissedTimesheetPage()).rejects.toThrow("REDIRECT:/portal")
  })

  it("lets a signed-in admin open draft invoices and missed timesheets", async () => {
    cookieJar.value = sessionCookieValue(session("w-mav", "admin"))
    const invoices = renderToStaticMarkup(await AdminInvoicesPage({ searchParams: {} }))
    expect(invoices).toContain("Draft invoices")
    expect(invoices).toContain("Xero issues the final invoice")
    expect(invoices).not.toContain("Pty Ltd")
    const missed = renderToStaticMarkup(await MissedTimesheetPage())
    expect(missed).toContain("Missed timesheet")
    expect(missed).toContain("Record a missed timesheet")
  })

  it("rejects signed-out and worker calls to the new admin APIs", async () => {
    const signedOut = await Promise.all([
      getInvoices(),
      postInvoices(new Request("http://localhost/api", { method: "POST", body: "{}" })),
      getWeekCsv(new Request("http://localhost/api/portal/admin/invoices/csv")),
      getDraftCsv(new Request("http://localhost/api"), { params: Promise.resolve({ id: "inv-1" }) }),
      postVoid(new Request("http://localhost/api", { method: "POST", body: JSON.stringify({ reason: "x" }) }), {
        params: Promise.resolve({ id: "inv-1" }),
      }),
      postMissed(new Request("http://localhost/api", { method: "POST", body: "{}" })),
    ])
    for (const response of signedOut) expect(response.status).toBe(401)

    cookieJar.value = sessionCookieValue(session("w-sam", "worker"))
    const worker = await getInvoices()
    expect(worker.status).toBe(401)
  })

  it("keeps the existing Hours Export for Xero available to admin", async () => {
    cookieJar.value = sessionCookieValue(session("w-mav", "admin"))
    const xero = await getXero()
    expect(xero.status).toBe(200)
    expect(await xero.text()).toContain("employee,date,start,finish,break,hours")
  })
})

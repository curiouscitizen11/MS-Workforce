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

import AdminPayrollPage from "@/app/portal/admin/payroll/page"
import AdminReportsPage from "@/app/portal/admin/reports/page"
import { GET as getPayroll, POST as postPayroll } from "@/app/api/portal/admin/payroll/route"
import { GET as getPayrollCsv } from "@/app/api/portal/admin/payroll/csv/route"
import { POST as postPayrollVoid } from "@/app/api/portal/admin/payroll/[id]/void/route"
import { GET as getArchive } from "@/app/api/portal/admin/archive/route"
import { GET as getReports } from "@/app/api/portal/admin/reports/route"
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

describe("payroll, reports and archive protection", () => {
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
    await expect(AdminPayrollPage({ searchParams: {} })).rejects.toThrow("REDIRECT:/portal/login")
    await expect(AdminReportsPage({ searchParams: {} })).rejects.toThrow("REDIRECT:/portal/login")
  })

  it("sends a signed-in worker away from the new admin screens", async () => {
    cookieJar.value = sessionCookieValue(session("w-sam", "worker"))
    await expect(AdminPayrollPage({ searchParams: {} })).rejects.toThrow("REDIRECT:/portal")
    await expect(AdminReportsPage({ searchParams: {} })).rejects.toThrow("REDIRECT:/portal")
  })

  it("lets a signed-in admin open payroll and reports", async () => {
    cookieJar.value = sessionCookieValue(session("w-mav", "admin"))
    const payroll = renderToStaticMarkup(await AdminPayrollPage({ searchParams: {} }))
    expect(payroll).toContain("Payroll summary")
    expect(payroll).toContain("Check figure only")
    expect(payroll).not.toContain("Pty Ltd")
    const reports = renderToStaticMarkup(await AdminReportsPage({ searchParams: {} }))
    expect(reports).toContain("Margin and hours")
    expect(reports).toContain("Direct margin (overheads not deducted)")
    expect(reports).toContain("7-year archive")
    expect(reports).not.toContain("Pty Ltd")
  })

  it("rejects signed-out and worker calls to the new admin APIs", async () => {
    const signedOut = await Promise.all([
      getPayroll(new Request("http://localhost/api/portal/admin/payroll")),
      postPayroll(new Request("http://localhost/api", { method: "POST", body: "{}" })),
      getPayrollCsv(new Request("http://localhost/api/portal/admin/payroll/csv")),
      postPayrollVoid(new Request("http://localhost/api", { method: "POST", body: JSON.stringify({ reason: "x" }) }), {
        params: Promise.resolve({ id: "PAY-1" }),
      }),
      getArchive(new Request("http://localhost/api/portal/admin/archive?month=2027-01")),
      getReports(new Request("http://localhost/api/portal/admin/reports")),
    ])
    for (const response of signedOut) expect(response.status).toBe(401)

    cookieJar.value = sessionCookieValue(session("w-sam", "worker"))
    const worker = await getPayroll(new Request("http://localhost/api/portal/admin/payroll"))
    expect(worker.status).toBe(401)
  })

  it("keeps the existing Hours Export for Xero available to admin", async () => {
    cookieJar.value = sessionCookieValue(session("w-mav", "admin"))
    const xero = await getXero()
    expect(xero.status).toBe(200)
    expect(await xero.text()).toContain("employee,date,start,finish,break,hours")
  })
})

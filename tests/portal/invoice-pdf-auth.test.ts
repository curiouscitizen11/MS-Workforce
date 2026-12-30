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

import { GET as getPdf } from "@/app/api/portal/admin/invoices/[id]/pdf/route"
import { createDraftInvoices } from "@/lib/portal/invoice-admin"
import { sessionCookieValue } from "@/lib/portal/session"
import { getStore, resetMemoryStoreForTests } from "@/lib/portal/store"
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

describe("draft invoice PDF protection", () => {
  beforeEach(() => {
    cookieJar.value = ""
    resetMemoryStoreForTests()
    vi.stubEnv("PORTAL_MODE", "mock")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    resetMemoryStoreForTests()
  })

  it("returns 401 for a signed-out visitor and 403 for a worker, without leaking invoice data", async () => {
    const signedOut = await getPdf(new Request("http://localhost/api"), { params: Promise.resolve({ id: "inv-secret" }) })
    expect(signedOut.status).toBe(401)
    expect(await signedOut.text()).not.toContain("Example Build")
    expect(signedOut.headers.get("content-type") || "").not.toContain("pdf")

    cookieJar.value = sessionCookieValue(session("w-sam", "worker"))
    const worker = await getPdf(new Request("http://localhost/api"), { params: Promise.resolve({ id: "inv-secret" }) })
    expect(worker.status).toBe(403)
    expect(await worker.text()).not.toContain("Example Build")
    expect(worker.headers.get("content-type") || "").not.toContain("pdf")
  })

  it("lets admin download a PDF for a created draft", async () => {
    cookieJar.value = sessionCookieValue(session("w-mav", "admin"))
    const store = await getStore()
    let draft = (await store.invoiceDrafts.all()).find((row) => row.status !== "void")
    if (!draft) {
      const sheet = await store.timesheets.get("ts-sam-yest")
      expect(sheet?.payWeek).toBeTruthy()
      const created = await createDraftInvoices(store, "w-mav", sheet!.payWeek!, new Date())
      expect(created.ok).toBe(true)
      if (!created.ok) return
      draft = created.drafts[0]
    }
    expect(draft).toBeTruthy()
    if (!draft) return
    const response = await getPdf(new Request("http://localhost/api"), { params: Promise.resolve({ id: draft.id }) })
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/pdf")
    expect(response.headers.get("content-disposition")).toContain('filename="MS-Workforce-Invoice-' + draft.draftNumber + '.pdf"')
    const bytes = new Uint8Array(await response.arrayBuffer())
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-")
  })
})

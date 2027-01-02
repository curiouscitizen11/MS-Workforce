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

import BuilderHomePage from "@/app/portal/builder/page"
import BuilderPlacementPage from "@/app/portal/builder/placements/[id]/page"
import AdminBuilderLoginsPage from "@/app/portal/admin/builder-logins/page"
import { GET as getBuilderPlacements } from "@/app/api/portal/builder/placements/route"
import { GET as getBuilderPlacement } from "@/app/api/portal/builder/placements/[id]/route"
import { GET as getAdminPlacements } from "@/app/api/portal/admin/placements/route"
import { GET as getAdminBuilderLogins, POST as postAdminBuilderLogins } from "@/app/api/portal/admin/builder-logins/route"
import { sessionCookieValue } from "@/lib/portal/session"
import { resetMemoryStoreForTests } from "@/lib/portal/store"
import type { Session } from "@/lib/portal/types"

function session(workerId: string, role: Session["role"], builderId?: string): Session {
  return {
    id: "ses-" + workerId,
    workerId,
    role,
    builderId,
    createdAt: "2026-12-19T00:00:00.000Z",
    expiresAt: "2027-12-19T00:00:00.000Z",
  }
}

describe("builder pages and API isolation", () => {
  beforeEach(() => {
    cookieJar.value = ""
    resetMemoryStoreForTests()
    vi.stubEnv("PORTAL_MODE", "mock")
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    resetMemoryStoreForTests()
  })

  it("sends a signed-out visitor to the builder login", async () => {
    await expect(BuilderHomePage()).rejects.toThrow("REDIRECT:/portal/builder/login")
  })

  it("sends a worker away from the builder home", async () => {
    cookieJar.value = sessionCookieValue(session("w-sam", "worker"))
    await expect(BuilderHomePage()).rejects.toThrow("REDIRECT:/portal")
  })

  it("lets builder A see only Example Build Co placements", async () => {
    cookieJar.value = sessionCookieValue(session("ba-alex-example", "builder", "builder-example"))
    const html = renderToStaticMarkup(await BuilderHomePage())
    expect(html).toContain("Example Build Co")
    expect(html).toContain("Sam L.")
    expect(html).not.toContain("Harbour Homes")
    expect(html).not.toContain("place-p-2026-031")
    expect(html).not.toContain("Sam Lee")
    expect(html).not.toContain("See rate card")
    expect(html).not.toContain("$42")
    expect(html).not.toContain("Pty Ltd")
    expect(html).toMatch(/\d{2}\/\d{2}\/\d{4}/)
  })

  it("lets builder B see only Harbour Homes placements", async () => {
    cookieJar.value = sessionCookieValue(session("ba-jordan-harbour", "builder", "builder-harbour"))
    const html = renderToStaticMarkup(await BuilderHomePage())
    expect(html).toContain("Harbour Homes")
    expect(html).toContain("Jordan B.")
    expect(html).not.toContain("Example Build Co")
    expect(html).not.toContain("Sam L.")
  })

  it("hides another builder's placement when the id is guessed in the page", async () => {
    cookieJar.value = sessionCookieValue(session("ba-alex-example", "builder", "builder-example"))
    await expect(BuilderPlacementPage({ params: { id: "place-p-2026-031" } })).rejects.toThrow("NOT_FOUND")
    const own = renderToStaticMarkup(await BuilderPlacementPage({ params: { id: "place-p-2026-017" } }))
    expect(own).toContain("Sam L.")
    expect(own).not.toContain("See rate card")
  })

  it("blocks builder A from builder B placements on the API, including guessed ids", async () => {
    cookieJar.value = sessionCookieValue(session("ba-alex-example", "builder", "builder-example"))
    const list = await getBuilderPlacements()
    expect(list.status).toBe(200)
    const body = (await list.json()) as { builder: { id: string }; placements: { id: string }[] }
    expect(body.builder.id).toBe("builder-example")
    expect(body.placements.some((row) => row.id === "place-p-2026-031")).toBe(false)
    const guessed = await getBuilderPlacement(new Request("http://localhost/api/portal/builder/placements/place-p-2026-031"), {
      params: Promise.resolve({ id: "place-p-2026-031" }),
    })
    expect(guessed.status).toBe(404)
    const own = await getBuilderPlacement(new Request("http://localhost/api/portal/builder/placements/place-p-2026-017"), {
      params: Promise.resolve({ id: "place-p-2026-017" }),
    })
    expect(own.status).toBe(200)
    const adminList = await getAdminPlacements()
    expect(adminList.status).toBe(401)
  })

  it("blocks a worker and a signed-out visitor from the builder placements API", async () => {
    const signedOut = await getBuilderPlacements()
    expect(signedOut.status).toBe(401)
    cookieJar.value = sessionCookieValue(session("w-sam", "worker"))
    const worker = await getBuilderPlacements()
    expect(worker.status).toBe(403)
  })

  it("lets admin open builder logins and blocks a builder from that screen", async () => {
    cookieJar.value = sessionCookieValue(session("w-mav", "admin"))
    const html = renderToStaticMarkup(await AdminBuilderLoginsPage())
    expect(html).toContain("Builder logins")
    expect(html).toContain("alex.chen@example.com")
    expect(html).not.toContain("Pty Ltd")
    const listed = await getAdminBuilderLogins()
    expect(listed.status).toBe(200)
    cookieJar.value = sessionCookieValue(session("ba-alex-example", "builder", "builder-example"))
    await expect(AdminBuilderLoginsPage()).rejects.toThrow("REDIRECT:/portal/builder")
    const blocked = await postAdminBuilderLogins(
      new Request("http://localhost/api/portal/admin/builder-logins", {
        method: "POST",
        body: JSON.stringify({ builderId: "builder-harbour", name: "Nope", email: "nope@example.com" }),
      }),
    )
    expect(blocked.status).toBe(401)
  })

  it("rejects a builder cookie whose builder id does not match the login record", async () => {
    cookieJar.value = sessionCookieValue(session("ba-alex-example", "builder", "builder-harbour"))
    await expect(BuilderHomePage()).rejects.toThrow("REDIRECT:/portal/builder/login")
    const list = await getBuilderPlacements()
    expect(list.status).toBe(401)
  })

  it("hides an ended placement even when the id belongs to the signed-in builder", async () => {
    cookieJar.value = sessionCookieValue(session("ba-alex-example", "builder", "builder-example"))
    await expect(BuilderPlacementPage({ params: { id: "place-p-2026-022" } })).rejects.toThrow("NOT_FOUND")
    const ended = await getBuilderPlacement(new Request("http://localhost/api/portal/builder/placements/place-p-2026-022"), {
      params: Promise.resolve({ id: "place-p-2026-022" }),
    })
    expect(ended.status).toBe(404)
  })
})

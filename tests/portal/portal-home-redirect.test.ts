import { describe, expect, it } from "vitest"
import { portalAdminLoginRedirect, portalBuilderLoginRedirect, portalHomeLoginRedirect, sessionCookieValue } from "@/lib/portal/session"
import type { Session } from "@/lib/portal/types"

const session: Session = {
  id: "ses-1",
  workerId: "w-sam",
  role: "worker",
  createdAt: "2026-11-13T00:00:00.000Z",
  expiresAt: "2026-12-13T00:00:00.000Z",
}

describe("signed-out portal home", () => {
  it("sends a signed-out visitor to login and leaves a current session on the portal", () => {
    const now = Date.parse("2026-11-13T04:00:00.000Z")
    expect(portalHomeLoginRedirect("/portal", undefined, now)).toBe("/portal/login")
    expect(portalHomeLoginRedirect("/portal/", "", now)).toBe("/portal/login")
    expect(portalHomeLoginRedirect("/portal", "not-a-session", now)).toBe("/portal/login")
    const expired = sessionCookieValue({ ...session, expiresAt: "2026-11-01T00:00:00.000Z" })
    expect(portalHomeLoginRedirect("/portal", expired, now)).toBe("/portal/login")
    expect(portalHomeLoginRedirect("/portal", sessionCookieValue(session), now)).toBeNull()
    expect(portalHomeLoginRedirect("/portal/login", undefined, now)).toBeNull()
    expect(portalHomeLoginRedirect("/portal/offers", undefined, now)).toBeNull()
  })
})

describe("signed-out admin desk", () => {
  it("sends a signed-out visitor to the shared login and leaves a current session for the page check", () => {
    const now = Date.parse("2026-11-13T04:00:00.000Z")
    const adminSession = { ...session, workerId: "w-mav", role: "admin" as const }
    expect(portalAdminLoginRedirect("/portal/admin", undefined, now)).toBe("/portal/login")
    expect(portalAdminLoginRedirect("/portal/admin/", "", now)).toBe("/portal/login")
    expect(portalAdminLoginRedirect("/portal/admin/rates", "not-a-session", now)).toBe("/portal/login")
    const expired = sessionCookieValue({ ...adminSession, expiresAt: "2026-11-01T00:00:00.000Z" })
    expect(portalAdminLoginRedirect("/portal/admin/rates", expired, now)).toBe("/portal/login")
    expect(portalAdminLoginRedirect("/portal/admin", sessionCookieValue(adminSession), now)).toBeNull()
    expect(portalAdminLoginRedirect("/portal/admin/rates", sessionCookieValue(session), now)).toBeNull()
    expect(portalAdminLoginRedirect("/portal/login", undefined, now)).toBeNull()
    expect(portalAdminLoginRedirect("/portal/login/admin", undefined, now)).toBeNull()
    expect(portalAdminLoginRedirect("/portal", undefined, now)).toBeNull()
  })
})

describe("signed-out builder home", () => {
  it("sends a signed-out visitor to the builder login and leaves the login page open", () => {
    const now = Date.parse("2026-11-13T04:00:00.000Z")
    expect(portalBuilderLoginRedirect("/portal/builder", undefined, now)).toBe("/portal/builder/login")
    expect(portalBuilderLoginRedirect("/portal/builder/placements/place-p-2026-017", "", now)).toBe("/portal/builder/login")
    expect(portalBuilderLoginRedirect("/portal/builder/login", undefined, now)).toBeNull()
    expect(portalBuilderLoginRedirect("/portal/builder", sessionCookieValue(session), now)).toBeNull()
  })
})

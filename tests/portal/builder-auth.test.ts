import { describe, expect, it } from "vitest"
import { BUILDER_SESSION_MS } from "@/lib/portal/config"
import {
  createBuilderLogin,
  requestBuilderEmailOtp,
  setBuilderLoginStatus,
  verifyBuilderEmailOtp,
} from "@/lib/portal/builder-auth"
import { requestEmailOtp, verifyEmailOtp, type Ctx } from "@/lib/portal/services"
import { createNotify } from "@/lib/portal/notify"
import { createMemoryStore } from "@/lib/portal/store"

function harness(now = new Date("2026-12-20T01:00:00.000Z")) {
  const store = createMemoryStore({ seed: true, now })
  const notify = createNotify(store, "mock", async () => {
    throw new Error("network")
  })
  const ctx: Ctx = { store, now, mode: "mock", notify }
  return { ctx, store }
}

describe("builder login", () => {
  it("lets a builder contact sign in with an email code and keeps the session at 12 hours", async () => {
    const { ctx } = harness()
    const sent = await requestBuilderEmailOtp(ctx, { email: "Alex.Chen@example.com", ip: "203.0.113.40" })
    expect(sent.ok).toBe(true)
    if (!sent.ok || !sent.devCode) throw new Error("missing code")
    const logged = await verifyBuilderEmailOtp(ctx, { email: "alex.chen@example.com", code: sent.devCode })
    expect(logged.ok).toBe(true)
    if (!logged.ok) return
    expect(logged.session.role).toBe("builder")
    expect(logged.session.builderId).toBe("builder-example")
    expect(logged.account.id).toBe("ba-alex-example")
    expect(Date.parse(logged.session.expiresAt) - ctx.now.getTime()).toBe(BUILDER_SESSION_MS)
  })

  it("does not let a worker email use the builder login, or a builder email use the worker login", async () => {
    const { ctx } = harness()
    const builderOnWorker = await requestEmailOtp(ctx, { email: "alex.chen@example.com", ip: "203.0.113.41" })
    expect(builderOnWorker.ok).toBe(false)
    const workerOnBuilder = await requestBuilderEmailOtp(ctx, { email: "sam.lee@example.com", ip: "203.0.113.42" })
    expect(workerOnBuilder.ok).toBe(false)
    const workerCode = await requestEmailOtp(ctx, { email: "sam.lee@example.com", ip: "203.0.113.43" })
    expect(workerCode.ok).toBe(true)
    if (!workerCode.ok || !workerCode.devCode) throw new Error("missing worker code")
    const workerLogin = await verifyEmailOtp(ctx, { email: "sam.lee@example.com", code: workerCode.devCode })
    expect(workerLogin.ok).toBe(true)
  })

  it("lets admin create a login for one builder and turn it off", async () => {
    const { ctx, store } = harness()
    const created = await createBuilderLogin(ctx, "w-mav", {
      builderId: "builder-harbour",
      name: "Pat Nguyen",
      email: "pat.nguyen@example.com",
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.account.builderId).toBe("builder-harbour")
    const sent = await requestBuilderEmailOtp(ctx, { email: "pat.nguyen@example.com", ip: "203.0.113.44" })
    expect(sent.ok).toBe(true)
    const disabled = await setBuilderLoginStatus(ctx, "w-mav", { accountId: created.account.id, status: "Disabled" })
    expect(disabled.ok).toBe(true)
    const blocked = await requestBuilderEmailOtp(ctx, { email: "pat.nguyen@example.com", ip: "203.0.113.45" })
    expect(blocked.ok).toBe(false)
    const workerAttempt = await createBuilderLogin(ctx, "w-sam", {
      builderId: "builder-example",
      name: "Nope",
      email: "nope@example.com",
    })
    expect(workerAttempt.ok).toBe(false)
    expect((await store.builderAccounts.all()).some((row) => row.email === "nope@example.com")).toBe(false)
  })

  it("refuses a builder login that reuses a worker email", async () => {
    const { ctx } = harness()
    const clash = await createBuilderLogin(ctx, "w-mav", {
      builderId: "builder-example",
      name: "Sam Lee",
      email: "sam.lee@example.com",
    })
    expect(clash.ok).toBe(false)
  })
})

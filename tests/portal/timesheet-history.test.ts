import { describe, expect, it } from "vitest"
import { hoursSignStamp } from "@/lib/portal/hours"
import { createNotify } from "@/lib/portal/notify"
import { approveTimesheetForPay, correctTimesheet, recordSiteContactReply, submitTimesheet, type Ctx } from "@/lib/portal/services"
import { createMemoryStore } from "@/lib/portal/store"

const now = new Date("2026-10-17T01:00:00.000Z")

function harness() {
  const store = createMemoryStore({ seed: true, now })
  const ctx: Ctx = { store, now, mode: "mock", notify: createNotify(store, "mock") }
  return { ctx, store }
}

const hours = {
  workerId: "w-sam",
  offerId: "offer-sam-today",
  workDate: "2026-10-17",
  start: "07:00",
  finish: "15:30",
  breakMinutes: 30,
  breakStart: "12:00",
  tasks: "Carrying materials",
  incident: false,
  workerConfirmed: true,
  supervisorName: "Alex Stone",
  supervisorEmail: "alex.stone@example.com",
  supervisorRole: "Site supervisor",
  supervisorConfirmed: true,
  signaturePng: "data:image/png;base64,abc",
  signedHours: hoursSignStamp({ start: "07:00", finish: "15:30", breakMinutes: 30, breakStart: "12:00" }),
}

describe("timesheet approval snapshot and history", () => {
  it("locks the rate snapshot at approval and leaves it unchanged after a later card edit", async () => {
    const { ctx, store } = harness()
    const saved = await submitTimesheet(ctx, hours)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    const approved = await approveTimesheetForPay(ctx, "w-mav", saved.id)
    expect(approved.ok).toBe(true)
    const before = await store.timesheets.get(saved.id)
    expect(before?.rateSnapshot?.payRateUsed).toBe(30)
    expect(before?.rateSnapshot?.chargeRateUsed).toBe(70)
    expect(before?.rateSnapshot?.faresApplicable).toBe(true)
    expect(before?.rateSnapshot?.rateSource).toBe("placement")
    expect(before?.rateSnapshot?.snapshotAt).toBe(now.toISOString())
    const card = await store.rateCards.get("rate-place-017")
    expect(card).toBeTruthy()
    if (!card) return
    card.payRate = 99
    card.chargeRate = 120
    card.saturdayChargeRate = 140
    await store.rateCards.save(card)
    const after = await store.timesheets.get(saved.id)
    expect(after?.rateSnapshot).toEqual(before?.rateSnapshot)
  })

  it("stops approval when no rate card matches", async () => {
    const { ctx, store } = harness()
    for (const card of await store.rateCards.all()) await store.rateCards.remove(card.id)
    const saved = await submitTimesheet(ctx, hours)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    const approved = await approveTimesheetForPay(ctx, "w-mav", saved.id)
    expect(approved.ok).toBe(false)
    if (!approved.ok) expect(approved.error).toMatch(/no rate card/i)
    expect((await store.timesheets.get(saved.id))?.status).not.toBe("Approved")
  })

  it("keeps the original supervisor signature when hours are corrected", async () => {
    const { ctx, store } = harness()
    const saved = await submitTimesheet(ctx, hours)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect((await approveTimesheetForPay(ctx, "w-mav", saved.id)).ok).toBe(true)
    const missingReason = await correctTimesheet(ctx, "w-mav", saved.id, {
      start: "07:00",
      finish: "15:00",
      breakMinutes: 30,
      breakStart: "12:00",
    })
    expect(missingReason.ok).toBe(false)
    const corrected = await correctTimesheet(ctx, "w-mav", saved.id, {
      start: "07:00",
      finish: "15:00",
      breakMinutes: 30,
      breakStart: "12:00",
      note: "Supervisor confirmed an earlier finish",
    })
    expect(corrected.ok).toBe(true)
    const sheet = await store.timesheets.get(saved.id)
    expect(sheet?.signaturePng).toBe(hours.signaturePng)
    expect(sheet?.supervisorName).toBe("Alex Stone")
    expect(sheet?.supervisorEmail).toBe("alex.stone@example.com")
    expect(sheet?.status).toBe("Approved")
    expect(sheet?.originalSigned?.signaturePng).toBe(hours.signaturePng)
    expect(sheet?.originalSigned?.finish).toBe("15:30")
    expect(sheet?.originalSigned?.totalHours).toBe(8)
    expect(sheet?.finish).toBe("15:00")
    expect(sheet?.corrections).toHaveLength(1)
    expect(sheet?.corrections?.[0]?.reason).toBe("Supervisor confirmed an earlier finish")
    expect(sheet?.corrections?.[0]?.editorId).toBe("w-mav")
    expect(sheet?.rateSnapshot?.payRateUsed).toBe(30)
  })

  it("records Thursday site-contact confirmation or dispute", async () => {
    const { ctx, store } = harness()
    const saved = await submitTimesheet(ctx, hours)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    const pending = await recordSiteContactReply(ctx, "w-mav", saved.id, { status: "pending" })
    expect(pending.ok).toBe(true)
    const disputed = await recordSiteContactReply(ctx, "w-sam", saved.id, { status: "disputed", note: "Hours look long" })
    expect(disputed.ok).toBe(false)
    const confirmed = await recordSiteContactReply(ctx, "w-mav", saved.id, { status: "confirmed", note: "Site office agreed" })
    expect(confirmed.ok).toBe(true)
    const sheet = await store.timesheets.get(saved.id)
    expect(sheet?.siteContactStatus).toBe("confirmed")
    expect(sheet?.siteContactNote).toBe("Site office agreed")
  })
})

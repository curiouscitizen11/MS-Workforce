import { describe, expect, it } from "vitest"
import { resolveRateCard, snapshotFromRate } from "@/lib/portal/rate-cards"
import { saveBuilder, savePlacement, saveRateCard } from "@/lib/portal/rate-admin"
import { createMemoryStore } from "@/lib/portal/store"
import type { Placement, RateCard } from "@/lib/portal/types"

const placement: Placement = {
  id: "plc-1",
  placementRef: "P-2026-100",
  builderId: "bld-1",
  role: "Labourer",
}

function card(partial: Partial<RateCard> & Pick<RateCard, "id" | "level" | "payRate" | "chargeRate">): RateCard {
  return {
    role: "Labourer",
    faresApplicable: true,
    startDate: "2026-01-01",
    ...partial,
  }
}

describe("rate card precedence", () => {
  const lookup = { workDate: "2026-10-17", workerId: "w-sam", placementRef: "P-2026-100", role: "Labourer" }

  it("uses placement override before client default and role default", () => {
    const result = resolveRateCard(
      lookup,
      [
        card({ id: "role", level: "role-worker", payRate: 30, chargeRate: 50 }),
        card({ id: "client", level: "client", builderId: "bld-1", payRate: 31, chargeRate: 55 }),
        card({ id: "place", level: "placement", placementId: "plc-1", placementRef: "P-2026-100", payRate: 33, chargeRate: 60 }),
      ],
      [placement],
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.rate.source).toBe("placement")
    expect(result.rate.payRateUsed).toBe(33)
    expect(result.rate.chargeRateUsed).toBe(60)
  })

  it("falls back to the client default, then the role default", () => {
    const client = resolveRateCard(
      lookup,
      [
        card({ id: "role", level: "role-worker", payRate: 30, chargeRate: 50 }),
        card({ id: "client", level: "client", builderId: "bld-1", payRate: 31, chargeRate: 55 }),
      ],
      [placement],
    )
    expect(client.ok && client.rate.source).toBe("client")
    const role = resolveRateCard(lookup, [card({ id: "role", level: "role-worker", payRate: 30, chargeRate: 50 })], [placement])
    expect(role.ok && role.rate.source).toBe("role-worker")
  })

  it("uses the rate in force on the work date and stops when none is found", () => {
    const later = resolveRateCard(
      lookup,
      [
        card({ id: "old", level: "role-worker", payRate: 30, chargeRate: 50, startDate: "2026-01-01", endDate: "2026-06-30" }),
        card({ id: "new", level: "role-worker", payRate: 34, chargeRate: 58, startDate: "2026-07-01" }),
      ],
      [placement],
    )
    expect(later.ok && later.rate.card.id).toBe("new")
    const missing = resolveRateCard(lookup, [], [placement])
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.error).toMatch(/never treated as zero/i)
  })

  it("uses a Saturday charge rate when the card has one", () => {
    const result = resolveRateCard(
      { ...lookup, workDate: "2026-10-17" },
      [card({ id: "sat", level: "role-worker", payRate: 30, chargeRate: 50, saturdayChargeRate: 70 })],
      [placement],
    )
    // 17 Oct 2026 is a Saturday.
    expect(result.ok && result.rate.chargeRateUsed).toBe(70)
  })
})

describe("rate card admin saves", () => {
  it("stores builders, placements and numeric cards without wiping free-text rates", async () => {
    const store = createMemoryStore({ seed: false })
    const builder = await saveBuilder(store, { name: "Example Build Co" })
    expect(builder.ok).toBe(true)
    if (!builder.ok) return
    const placementSave = await savePlacement(store, {
      placementRef: "P-2026-200",
      builderId: builder.builder.id,
      role: "Labourer",
      rateToClientText: "$65 an hour",
      rateToWorkerText: "$42 an hour",
    })
    expect(placementSave.ok).toBe(true)
    if (!placementSave.ok) return
    expect(placementSave.placement.rateToClientText).toBe("$65 an hour")
    const saved = await saveRateCard(store, {
      level: "placement",
      placementId: placementSave.placement.id,
      role: "Labourer",
      payRate: 30,
      chargeRate: 50,
      faresApplicable: true,
      dailyFares: 20,
      startDate: "2026-01-01",
    })
    expect(saved.ok).toBe(true)
    const zero = await saveRateCard(store, {
      level: "role-worker",
      role: "Labourer",
      payRate: 0,
      chargeRate: 50,
      startDate: "2026-01-01",
    })
    expect(zero.ok).toBe(false)
  })
})

describe("rate snapshot", () => {
  it("copies the resolved figures so a later card edit cannot rewrite them", () => {
    const resolved = resolveRateCard(
      { workDate: "2026-10-16", workerId: "w-sam", placementRef: "P-2026-100", role: "Labourer" },
      [card({ id: "role", level: "role-worker", payRate: 30, chargeRate: 50, dailyFares: 20 })],
      [placement],
    )
    expect(resolved.ok).toBe(true)
    if (!resolved.ok) return
    const snapshot = snapshotFromRate(resolved.rate, "2026-10-16T08:00:00.000Z")
    resolved.rate.card.payRate = 99
    resolved.rate.card.chargeRate = 120
    expect(snapshot.payRateUsed).toBe(30)
    expect(snapshot.chargeRateUsed).toBe(50)
    expect(snapshot.faresApplicable).toBe(true)
    expect(snapshot.rateSource).toBe("role-worker")
    expect(snapshot.snapshotAt).toBe("2026-10-16T08:00:00.000Z")
  })
})

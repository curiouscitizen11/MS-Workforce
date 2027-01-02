import { describe, expect, it } from "vitest"
import {
  activePlacementsForBuilder,
  loadBuilderHome,
  placementForBuilder,
  placementIsActive,
  toBuilderPlacementView,
  workerShortName,
} from "@/lib/portal/builder-portal"
import { createMemoryStore } from "@/lib/portal/store"

const today = "2026-12-20"

describe("builder placement isolation", () => {
  it("shortens a worker name to first name and last initial", () => {
    expect(workerShortName("Sam Lee")).toBe("Sam L.")
    expect(workerShortName("Priya Shah")).toBe("Priya S.")
    expect(workerShortName("Alex")).toBe("Alex")
  })

  it("treats ended and past placements as inactive", () => {
    expect(placementIsActive({ status: "Active" }, today)).toBe(true)
    expect(placementIsActive({ status: "Ended" }, today)).toBe(false)
    expect(placementIsActive({ endDate: "2026-12-19" }, today)).toBe(false)
    expect(placementIsActive({ endDate: "2026-12-20" }, today)).toBe(true)
  })

  it("lists only the signed-in builder's active placements", async () => {
    const store = createMemoryStore({ seed: true, now: new Date("2026-12-20T01:00:00.000Z") })
    const example = await activePlacementsForBuilder(store, "builder-example", today)
    const harbour = await activePlacementsForBuilder(store, "builder-harbour", today)
    expect(example.length).toBeGreaterThan(0)
    expect(harbour.length).toBeGreaterThan(0)
    expect(example.every((row) => row.id !== "place-p-2026-031")).toBe(true)
    expect(harbour.map((row) => row.id)).toEqual(["place-p-2026-031"])
    expect(example.some((row) => row.id === "place-p-2026-022")).toBe(false)
    expect(example.map((row) => row.workers.join(" ")).join(" ")).toContain("Sam L.")
    expect(example.map((row) => row.workers.join(" ")).join(" ")).not.toContain("Sam Lee")
    expect(harbour[0]?.workers).toEqual(["Jordan B."])
  })

  it("refuses a guessed placement id that belongs to another builder", async () => {
    const store = createMemoryStore({ seed: true, now: new Date("2026-12-20T01:00:00.000Z") })
    expect(await placementForBuilder(store, "builder-example", "place-p-2026-031", today)).toBeNull()
    expect(await placementForBuilder(store, "builder-harbour", "place-p-2026-017", today)).toBeNull()
    expect(await placementForBuilder(store, "builder-example", "place-p-2026-022", today)).toBeNull()
    const own = await placementForBuilder(store, "builder-example", "place-p-2026-017", today)
    expect(own?.placementRef).toBe("P-2026-017")
    expect(own?.workers).toEqual(["Sam L."])
  })

  it("never puts rates or worker private details on the builder view", async () => {
    const store = createMemoryStore({ seed: true, now: new Date("2026-12-20T01:00:00.000Z") })
    const workers = await store.workers.all()
    const placement = await store.placements.get("place-p-2026-017")
    expect(placement?.rateToClientText).toBeTruthy()
    expect(placement?.rateToWorkerText).toBeTruthy()
    const view = toBuilderPlacementView(placement!, workers, today)
    const blob = JSON.stringify(view)
    expect(blob).not.toContain("See rate card")
    expect(blob).not.toContain("$42")
    expect(blob).not.toContain("0400")
    expect(blob).not.toContain("+61400")
    expect(blob).not.toContain("sam.lee@example.com")
    expect(blob).not.toContain("Dee Why")
    expect(blob).not.toMatch(/tfn|bank|super|bsb/i)
    const sam = workers.find((worker) => worker.id === "w-sam")
    expect(blob).not.toContain(sam?.mobile || "missing-mobile")
    expect(blob).not.toContain(sam?.address || "no-address-on-seed")
  })

  it("loads a builder home from the account's builder id, not a supplied id", async () => {
    const store = createMemoryStore({ seed: true, now: new Date("2026-12-20T01:00:00.000Z") })
    const account = await store.builderAccounts.get("ba-alex-example")
    expect(account).toBeTruthy()
    const home = await loadBuilderHome(store, account!, today)
    expect(home?.builder.id).toBe("builder-example")
    expect(home?.placements.some((row) => row.id === "place-p-2026-031")).toBe(false)
    const disabled = { ...account!, status: "Disabled" as const }
    expect(await loadBuilderHome(store, disabled, today)).toBeNull()
  })
})

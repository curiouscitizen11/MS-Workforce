import { describe, expect, it } from "vitest"
import { builderTimesheetViewLooksSafe, timesheetForBuilder, timesheetsForBuilder } from "@/lib/portal/builder-timesheets"
import { createMemoryStore } from "@/lib/portal/store"

describe("builder signed timesheet isolation", () => {
  it("lists only the signed-in builder's timesheets and hides pay rates", async () => {
    const store = createMemoryStore({ seed: true, now: new Date("2026-12-20T01:00:00.000Z") })
    const example = await timesheetsForBuilder(store, "builder-example")
    const harbour = await timesheetsForBuilder(store, "builder-harbour")
    expect(example.some((row) => row.id === "ts-sam-yest")).toBe(true)
    expect(example.some((row) => row.id === "ts-jordan-week")).toBe(false)
    expect(harbour.map((row) => row.id)).toEqual(["ts-jordan-week"])
    expect(example.every((row) => row.worker !== "Sam Lee")).toBe(true)
    expect(example.find((row) => row.id === "ts-sam-yest")?.worker).toBe("Sam L.")
    for (const row of [...example, ...harbour]) {
      expect(builderTimesheetViewLooksSafe(row)).toBe(true)
      const blob = JSON.stringify(row)
      expect(blob).not.toContain("Sam Lee")
      expect(blob).not.toContain("$42")
      expect(blob).not.toContain("0400")
      expect(blob).not.toMatch(/payRate|chargeRate|rateSnapshot/)
    }
  })

  it("returns null for a guessed timesheet id that belongs to another builder", async () => {
    const store = createMemoryStore({ seed: true, now: new Date("2026-12-20T01:00:00.000Z") })
    expect(await timesheetForBuilder(store, "builder-example", "ts-jordan-week")).toBeNull()
    expect(await timesheetForBuilder(store, "builder-harbour", "ts-sam-yest")).toBeNull()
    expect(await timesheetForBuilder(store, "builder-example", "ts-sam-yest")).toBeTruthy()
  })
})

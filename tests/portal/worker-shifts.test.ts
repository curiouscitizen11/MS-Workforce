import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { applyBreakPreset, breakChoiceProblem, breakPresetLabel } from "@/lib/portal/hours"
import { createMemoryStore } from "@/lib/portal/store"
import { workerShiftRowIsSafe, workerShiftRows } from "@/lib/portal/worker-shifts"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}))

vi.mock("@/app/portal/actions", () => ({
  lodgeTimesheet: async () => ({ ok: false as const, error: "not used" }),
}))

describe("0-min break preset", () => {
  it("sets no break in one tap and keeps short-shift rules", () => {
    expect(breakPresetLabel(0)).toBe("No break (0 min)")
    expect(applyBreakPreset(0, "12:00", { start: "07:00", finish: "10:30" })).toEqual({
      breakMinutes: 0,
      breakStart: "",
      warning: null,
    })
    expect(applyBreakPreset(30, "")).toEqual({ breakMinutes: 30, breakStart: "12:00", warning: null })
    expect(applyBreakPreset(0, "12:00", { start: "07:00", finish: "15:30" })).toEqual({
      breakMinutes: 30,
      breakStart: "12:00",
      warning: "Shifts of 4 hours or more need a 30-minute unpaid break.",
    })
    expect(breakChoiceProblem({ start: "07:00", finish: "10:30", breakMinutes: 0 })).toBeNull()
    expect(breakChoiceProblem({ start: "07:00", finish: "15:30", breakMinutes: 0 })).toMatch(/4 hours/)
  })

  it("shows the No break preset on the worker hours form", async () => {
    const { TimesheetForm } = await import("@/components/portal/TimesheetForm")
    const html = renderToStaticMarkup(
      createElement(TimesheetForm, {
        today: "2026-10-17",
        workerName: "Sam Lee",
        shifts: [
          {
            id: "offer-1",
            workDate: "2026-10-17",
            siteName: "Brookvale frame stage",
            suburb: "Brookvale",
            builder: "Site",
            start: "07:00",
            finish: "10:30",
            signer: "Pat Riley",
            signerRole: "Site supervisor",
          },
        ],
        savedSheets: [],
      }),
    )
    expect(html).toContain("No break (0 min)")
    expect(html).toContain("30 min")
    expect(html).not.toContain("45 min")
    expect(html).not.toContain("60 min")
    expect(html).toContain('data-testid="break-presets"')
    expect(html).toContain("Short shifts can use no break")
  })

  it("explains the 30-minute rule on a long shift form", async () => {
    const { TimesheetForm } = await import("@/components/portal/TimesheetForm")
    const html = renderToStaticMarkup(
      createElement(TimesheetForm, {
        today: "2026-10-17",
        workerName: "Sam Lee",
        shifts: [
          {
            id: "offer-1",
            workDate: "2026-10-17",
            siteName: "Brookvale frame stage",
            suburb: "Brookvale",
            builder: "Site",
            start: "07:00",
            finish: "15:30",
            signer: "Pat Riley",
            signerRole: "Site supervisor",
          },
        ],
        savedSheets: [],
      }),
    )
    expect(html).toContain("No break (0 min)")
    expect(html).toContain("30 min")
    expect(html).not.toContain("45 min")
    expect(html).toContain("Shifts of 4 hours or more need a 30-minute unpaid break.")
  })
})

describe("worker My Shifts scoping", () => {
  it("returns only the signed-in worker's shifts and hides charge rates, invoices and other workers", async () => {
    const store = createMemoryStore({ seed: true, now: new Date("2026-11-15T01:00:00.000Z") })
    const all = await store.timesheets.all()
    expect(all.some((sheet) => sheet.workerId === "w-priya")).toBe(true)
    const sam = workerShiftRows(all, "w-sam")
    const priya = workerShiftRows(all, "w-priya")
    expect(sam.length).toBeGreaterThan(0)
    expect(sam.every((row) => row.id.startsWith("ts-sam") || row.site.includes("Brookvale") || row.status)).toBe(true)
    expect(sam.some((row) => row.id === "ts-priya-away")).toBe(false)
    expect(priya.every((row) => row.id === "ts-priya-away")).toBe(true)
    expect(sam[0]?.workDateLabel).toMatch(/\d{1,2} \w{3} \d{4}/)
    expect(sam[0]?.stampedLabel).toMatch(/^Approved /)
    expect(sam[0]?.stampedLabel).toMatch(/AEDT|AEST|am|pm/)
    for (const row of sam) {
      expect(workerShiftRowIsSafe(row)).toBe(true)
      const encoded = JSON.stringify(row)
      expect(encoded).not.toContain("chargeRate")
      expect(encoded).not.toContain("invoice")
      expect(encoded).not.toContain("margin")
      expect(encoded).not.toContain("payRate")
      expect(encoded).not.toContain("w-priya")
    }
  })
})

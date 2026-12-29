import { readFileSync } from "fs"
import path from "path"
import { describe, expect, it } from "vitest"
import {
  EXAMPLE_RATE_BANNER,
  EXAMPLE_RATE_CONFIG,
  calculateChargeRate,
  inputsFromConfig,
  inspectAdminRateConfig,
  parseAdminRateConfig,
  reverseChargeRate,
} from "@/lib/portal/rate-calculator"
import { loadAdminRateConfig } from "@/lib/portal/rate-config"

const exampleJson = JSON.stringify(EXAMPLE_RATE_CONFIG)

describe("charge rate calculator", () => {
  it("uses charge = true cost / (1 - margin) and adds GST on top", () => {
    const input = inputsFromConfig(EXAMPLE_RATE_CONFIG)
    const at20 = calculateChargeRate(input)
    expect(at20.chargeExGst).toBeCloseTo(at20.trueCost / 0.8, 10)
    expect(at20.chargeInclGst).toBeCloseTo((at20.chargeExGst || 0) * 1.1, 10)
    expect(at20.profitPerHour).toBeCloseTo((at20.chargeExGst || 0) - at20.trueCost, 10)
    expect(at20.profitPerWeek).toBeCloseTo((at20.profitPerHour || 0) * 38, 10)

    const at15 = calculateChargeRate({ ...input, targetMarginPercent: 15 })
    expect(at15.trueCost).toBeCloseTo(at20.trueCost, 10)
    expect(at15.chargeExGst).toBeCloseTo(at15.trueCost / 0.85, 10)
    expect(at15.chargeExGst || 0).toBeLessThan(at20.chargeExGst || 0)

    const impossible = calculateChargeRate({ ...input, targetMarginPercent: 100 })
    expect(impossible.chargeExGst).toBeNull()
    expect(impossible.chargeInclGst).toBeNull()
  })

  it("reverses a quoted ex-GST charge into margin and profit", () => {
    const result = calculateChargeRate(inputsFromConfig(EXAMPLE_RATE_CONFIG))
    const quoted = (result.chargeExGst || 0) + 5
    const reverse = reverseChargeRate(result.trueCost, quoted, 38)
    expect(reverse.marginPercent).toBeCloseTo((1 - result.trueCost / quoted) * 100, 10)
    expect(reverse.profitPerHour).toBeCloseTo(quoted - result.trueCost, 10)
    expect(reverse.profitPerWeek).toBeCloseTo(reverse.profitPerHour * 38, 10)
    expect(reverseChargeRate(result.trueCost, 0, 38).marginPercent).toBeNull()
  })

  it("drops fixed overheads from the true cost when the toggle is off", () => {
    const input = inputsFromConfig(EXAMPLE_RATE_CONFIG)
    const withOverheads = calculateChargeRate({ ...input, includeFixedOverheads: true })
    const without = calculateChargeRate({ ...input, includeFixedOverheads: false })
    const overheadLine = withOverheads.lines.find((line) => line.id === "overheads")
    expect(overheadLine?.perHour).toBeCloseTo((200 * 12) / 2000, 10)
    expect(without.lines.find((line) => line.id === "overheads")?.perHour).toBe(0)
    expect(without.trueCost).toBeLessThan(withOverheads.trueCost)
    expect(withOverheads.trueCost - without.trueCost).toBeGreaterThan(overheadLine?.perHour || 0)
  })

  it("includes fares in the workers compensation base, matching the spreadsheet labourer figures", () => {
    const result = calculateChargeRate({
      payRate: 35.55,
      dailyFares: 22.41,
      daysPerWeek: 5,
      hoursPerWeek: 38,
      superPercent: 12,
      workersCompPercent: 3.224,
      publicLiabilityAnnual: 3000,
      annualBillableHours: 6433,
      payrollSoftwareMonthly: 97.27,
      variableAdminPerHour: 1.5,
      otherFixedOverheadsMonthly: 765.5,
      includeFixedOverheads: true,
      financingAnnualRatePercent: 10,
      paymentTermsDays: 22,
      targetMarginPercent: 20,
      gstPercent: 10,
    })
    const pay = result.lines.find((line) => line.id === "pay")?.perHour || 0
    const fares = result.lines.find((line) => line.id === "fares")?.perHour || 0
    const superLine = result.lines.find((line) => line.id === "super")?.perHour || 0
    const workers = result.lines.find((line) => line.id === "workers-comp")?.perHour || 0
    expect(fares).toBeCloseTo((22.41 * 5) / 38, 10)
    expect(superLine).toBeCloseTo(0.12 * (pay + fares), 10)
    expect(workers).toBeCloseTo(0.03224 * (pay + fares + superLine), 10)
    expect(workers).toBeCloseTo(1.3901, 4)
    expect(workers).not.toBeCloseTo(1.2951, 4)
    expect(result.chargeExGst).toBeCloseTo(60.47, 2)
    expect(result.trueCost).toBeCloseTo(48.37, 2)
  })

  it("spreads fares, super, workers compensation and financing into the hourly cost", () => {
    const result = calculateChargeRate(inputsFromConfig(EXAMPLE_RATE_CONFIG))
    const pay = result.lines.find((line) => line.id === "pay")?.perHour || 0
    const fares = result.lines.find((line) => line.id === "fares")?.perHour || 0
    const superLine = result.lines.find((line) => line.id === "super")?.perHour || 0
    const workers = result.lines.find((line) => line.id === "workers-comp")?.perHour || 0
    expect(pay).toBe(30)
    expect(fares).toBeCloseTo((20 * 5) / 38, 10)
    expect(superLine).toBeCloseTo(0.1 * (pay + fares), 10)
    expect(workers).toBeCloseTo(0.05 * (pay + fares + superLine), 10)
    const cash = result.lines.filter((line) => line.id !== "financing").reduce((sum, line) => sum + line.perHour, 0)
    expect(result.lines.find((line) => line.id === "financing")?.perHour).toBeCloseTo(cash * 0.1 * (14 / 365), 10)
    expect(result.trueCost).toBeCloseTo(result.lines.reduce((sum, line) => sum + line.perHour, 0), 10)
  })

  it("parses a valid config and rejects broken JSON or a missing role list", () => {
    const parsed = parseAdminRateConfig(exampleJson)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.config.roles[0]?.payRate).toBe(30)
    expect(parseAdminRateConfig("{nope")).toEqual({ ok: false, error: "invalid JSON" })
    expect(parseAdminRateConfig("[]").ok).toBe(false)
    expect(parseAdminRateConfig(JSON.stringify({ ...EXAMPLE_RATE_CONFIG, roles: [] })).ok).toBe(false)
    expect(parseAdminRateConfig(JSON.stringify({ ...EXAMPLE_RATE_CONFIG, targetMarginPercent: 100 })).ok).toBe(false)
    expect(inspectAdminRateConfig("")).toEqual({ present: false, ok: true, detail: "optional, using example data" })
    expect(inspectAdminRateConfig("{nope")).toEqual({ present: true, ok: false, detail: "invalid JSON" })
    expect(inspectAdminRateConfig(exampleJson)).toEqual({ present: true, ok: true, detail: "set" })
  })

  it("falls back to generic example data when the private setting is blank or invalid", () => {
    expect(loadAdminRateConfig("")).toMatchObject({ source: "example", invalid: false })
    expect(loadAdminRateConfig("").config.roles[0]?.payRate).toBe(30)
    expect(loadAdminRateConfig("{bad")).toMatchObject({ source: "example", invalid: true })
    expect(loadAdminRateConfig(exampleJson)).toMatchObject({ source: "env", invalid: false })
    expect(EXAMPLE_RATE_BANNER).toBe(
      "Example data — set ADMIN_RATE_CONFIG_JSON in hosting settings to load your live rates.",
    )
    expect(EXAMPLE_RATE_CONFIG.superPercent).toBe(10)
    expect(EXAMPLE_RATE_CONFIG.variableAdminPerHour).toBe(1)
  })

  it("keeps live calculator figures out of the public source", () => {
    const files = [
      "lib/portal/rate-calculator.ts",
      "lib/portal/rate-config.ts",
      "components/portal/RateCalculator.tsx",
      "app/portal/admin/rates/page.tsx",
    ]
    const banned = ["35.55", "48.37", "60.47", "3.224", "22.41", "765.50", "6433", "10.715"]
    for (const file of files) {
      const text = readFileSync(path.join(process.cwd(), file), "utf8")
      expect(text).not.toContain("Pty Ltd")
      expect(text).not.toContain("NEXT_PUBLIC_ADMIN_RATE")
      for (const figure of banned) expect(text).not.toContain(figure)
    }
    const client = readFileSync(path.join(process.cwd(), "components/portal/RateCalculator.tsx"), "utf8")
    expect(client).not.toContain("ADMIN_RATE_CONFIG_JSON")
    expect(client).not.toContain("rate-config")
    const page = readFileSync(path.join(process.cwd(), "app/portal/admin/rates/page.tsx"), "utf8")
    expect(page.indexOf("requireAdmin()")).toBeGreaterThan(-1)
    expect(page.indexOf("requireAdmin()")).toBeLessThan(page.indexOf("loadAdminRateConfig()"))
  })
})

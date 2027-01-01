import { describe, expect, it } from "vitest"
import {
  DEFAULT_CASUAL_PAY_RATE,
  DEFAULT_CHARGE_RATE,
  MEAL_ALLOWANCE,
  exampleCasualOtAfter,
  exampleCasualOtFirst,
  exampleChargeOtAfter,
  exampleChargeOtFirst,
  mealPenaltyRate,
  overtimeAfterRate,
  overtimeFirstRate,
} from "@/lib/portal/award"
import { defaultBreakMinutes, mealPenaltyHours, needsWorkThroughChoice } from "@/lib/portal/hours"
import { buildInvoiceLines } from "@/lib/portal/invoices"
import { splitTimesheetPay } from "@/lib/portal/pay-split"
import type { RateSnapshot } from "@/lib/portal/types"

const snapshot: RateSnapshot = {
  payRateUsed: DEFAULT_CASUAL_PAY_RATE,
  chargeRateUsed: DEFAULT_CHARGE_RATE,
  faresApplicable: true,
  rateSource: "role-worker",
  snapshotAt: "2027-01-14T00:00:00.000Z",
  rateCardId: "rate-sample",
  dailyFares: 22.41,
}

describe("award amounts from 1 July 2026", () => {
  it("scales casual pay and the default charge by 175/125 and 225/125", () => {
    expect(exampleCasualOtFirst()).toBe(49.77)
    expect(exampleCasualOtAfter()).toBe(63.99)
    expect(exampleChargeOtFirst()).toBe(91)
    expect(exampleChargeOtAfter()).toBe(117)
    expect(overtimeFirstRate(50)).toBe(70)
    expect(overtimeAfterRate(50)).toBe(90)
    expect(mealPenaltyRate(65)).toBe(117)
  })
})

describe("break defaults and meal penalty hours", () => {
  it("defaults short shifts to no break and auto-fills 30 min at 8 hours", () => {
    expect(defaultBreakMinutes("07:00", "10:30", "none")).toBe(0)
    expect(defaultBreakMinutes("07:00", "15:30", "none")).toBe(30)
    expect(defaultBreakMinutes("07:00", "15:30", "auto30at8")).toBe(30)
    expect(needsWorkThroughChoice("07:00", "15:30", 0)).toBe(true)
    expect(needsWorkThroughChoice("07:00", "12:00", 0)).toBe(false)
  })

  it("counts host-required penalty from the scheduled break to the finish", () => {
    expect(
      mealPenaltyHours({
        start: "07:00",
        finish: "15:30",
        breakMinutes: 0,
        workThrough: "host-required",
      }),
    ).toBe(3.5)
    expect(
      mealPenaltyHours({
        start: "07:00",
        finish: "15:30",
        breakMinutes: 0,
        workThrough: "voluntary",
      }),
    ).toBe(0)
  })
})

describe("weekday overtime, meal allowance and separate invoice lines", () => {
  it("splits 10.5 worked hours into ordinary, two overtime bands and a meal allowance", () => {
    const split = splitTimesheetPay({
      workDate: "2027-01-11",
      start: "07:00",
      finish: "17:30",
      breakMinutes: 0,
      hoursWorked: 10.5,
      workThrough: "voluntary",
      snapshot,
    })
    expect(split.ordinaryHours).toBe(8)
    expect(split.overtimeFirstHours).toBe(2)
    expect(split.overtimeAfterHours).toBe(0.5)
    expect(split.mealAllowance).toBe(MEAL_ALLOWANCE)
    expect(split.penaltyHours).toBe(0)
    const lines = buildInvoiceLines({
      timesheetId: "ts-ot",
      workerId: "w-a",
      workerName: "Worker A",
      role: "Labourer",
      placementRef: "P-1",
      workDate: "2027-01-11",
      start: "07:00",
      finish: "17:30",
      hoursWorked: 10.5,
      snapshot,
      breakMinutes: 0,
      workThrough: "voluntary",
    })
    if ("error" in lines) throw new Error(lines.error)
    expect(lines.map((line) => line.kind)).toEqual(["ordinary", "overtime-first", "overtime-after", "meal-allowance"])
    expect(lines.find((line) => line.kind === "overtime-first")?.unitAmount).toBe(91)
    expect(lines.find((line) => line.kind === "overtime-after")?.unitAmount).toBe(117)
    expect(lines.find((line) => line.kind === "meal-allowance")?.unitAmount).toBe(19.74)
  })

  it("bills host-required penalty hours at charge × 225/125 and does not invent weekend rates", () => {
    const split = splitTimesheetPay({
      workDate: "2027-01-11",
      start: "07:00",
      finish: "15:30",
      breakMinutes: 0,
      hoursWorked: 8.5,
      workThrough: "host-required",
      snapshot,
    })
    expect(split.penaltyHours).toBe(3.5)
    expect(split.ordinaryHours).toBe(5)
    expect(split.penaltyChargeRate).toBe(117)
    const saturday = splitTimesheetPay({
      workDate: "2027-01-09",
      start: "07:00",
      finish: "17:30",
      breakMinutes: 0,
      hoursWorked: 10.5,
      workThrough: "voluntary",
      snapshot,
    })
    expect(saturday.overtimeHours).toBe(0)
    expect(saturday.ordinaryHours).toBe(10.5)
    expect(saturday.weekendOrHoliday).toBe(true)
  })

  it("treats a crib break as taken unless admin marks it missed", () => {
    const taken = splitTimesheetPay({
      workDate: "2027-01-11",
      start: "07:00",
      finish: "17:30",
      breakMinutes: 0,
      hoursWorked: 10.5,
      workThrough: "voluntary",
      snapshot,
    })
    expect(taken.cribMissed).toBe(false)
    expect(taken.cribExtraHours).toBe(0)
    const missed = splitTimesheetPay({
      workDate: "2027-01-11",
      start: "07:00",
      finish: "17:30",
      breakMinutes: 0,
      hoursWorked: 10.5,
      workThrough: "voluntary",
      cribTaken: false,
      snapshot,
    })
    expect(missed.cribMissed).toBe(true)
    expect(missed.cribExtraHours).toBeCloseTo(20 / 60)
  })
})

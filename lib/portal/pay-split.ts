import {
  CRIB_AFTER_OT_HOURS,
  CRIB_MISSED_MINUTES,
  FARES_TRAVEL_ALLOWANCE,
  LIVING_AWAY_ALLOWANCE,
  MEAL_ALLOWANCE,
  MEAL_ALLOWANCE_OT_HOURS,
  ORDINARY_DAY_HOURS,
  OT_FIRST_BAND_HOURS,
  OWN_VEHICLE_PER_KM,
  WEEKEND_PH_NOTE,
  mealPenaltyRate,
  overtimeAfterRate,
  overtimeFirstRate,
} from "@/lib/portal/award"
import { mealPenaltyHours, type WorkThroughChoice } from "@/lib/portal/hours"
import { billedHours } from "@/lib/portal/invoices"
import { isNswPublicHoliday } from "@/lib/portal/public-holidays"
import { roundHalfUpCents, weekdayIndex } from "@/lib/portal/rate-cards"
import type { RateSnapshot, Timesheet } from "@/lib/portal/types"

export type PaySplit = {
  hoursWorked: number
  hoursPaid: number
  ordinaryHours: number
  overtimeFirstHours: number
  overtimeAfterHours: number
  penaltyHours: number
  overtimeHours: number
  mealAllowance: number
  cribMissed: boolean
  cribExtraHours: number
  faresAmount: number
  lafhaDays: number
  lafhaAmount: number
  vehicleKm: number
  vehicleAmount: number
  weekdayOt: boolean
  weekendOrHoliday: boolean
  workThrough?: WorkThroughChoice
  ordinaryPayRate: number
  otFirstPayRate: number
  otAfterPayRate: number
  penaltyPayRate: number
  ordinaryChargeRate: number
  otFirstChargeRate: number
  otAfterChargeRate: number
  penaltyChargeRate: number
  wages: number
  chargeHours: number
}

function weekdayOtApplies(workDate: string): boolean {
  if (isNswPublicHoliday(workDate)) return false
  const day = weekdayIndex(workDate)
  return day >= 1 && day <= 5
}

export function overtimeHoursFromWorked(hoursWorked: number, workDate: string): number {
  if (!weekdayOtApplies(workDate)) return 0
  return Math.max(0, roundHalfUpCents(hoursWorked - ORDINARY_DAY_HOURS))
}

export function splitPaidHours(input: {
  workDate: string
  hoursPaid: number
  penaltyHours: number
}): { ordinaryHours: number; overtimeFirstHours: number; overtimeAfterHours: number; penaltyHours: number } {
  const paid = Math.max(0, input.hoursPaid)
  const penalty = Math.min(paid, Math.max(0, input.penaltyHours))
  const rest = roundHalfUpCents(paid - penalty)
  if (!weekdayOtApplies(input.workDate)) {
    return { ordinaryHours: rest, overtimeFirstHours: 0, overtimeAfterHours: 0, penaltyHours: penalty }
  }
  const ordinaryHours = Math.min(ORDINARY_DAY_HOURS, rest)
  const overtime = Math.max(0, roundHalfUpCents(rest - ordinaryHours))
  const overtimeFirstHours = Math.min(OT_FIRST_BAND_HOURS, overtime)
  const overtimeAfterHours = Math.max(0, roundHalfUpCents(overtime - overtimeFirstHours))
  return { ordinaryHours, overtimeFirstHours, overtimeAfterHours, penaltyHours: penalty }
}

export function splitTimesheetPay(input: {
  workDate: string
  start: string
  finish: string
  breakMinutes: number
  breakStart?: string
  laterBreakStart?: string
  hoursWorked: number
  workThrough?: string | null
  cribTaken?: boolean | null
  lafhaDays?: number
  vehicleKm?: number
  snapshot: RateSnapshot
  faresDay?: number
}): PaySplit {
  const hoursWorked = roundHalfUpCents(input.hoursWorked)
  const hoursPaid = billedHours(hoursWorked)
  const workThrough = input.workThrough === "voluntary" || input.workThrough === "host-required" ? input.workThrough : undefined
  const rawPenalty = mealPenaltyHours({
    start: input.start,
    finish: input.finish,
    breakMinutes: input.breakMinutes,
    breakStart: input.breakStart,
    laterBreakStart: input.laterBreakStart,
    workThrough,
  })
  const penaltyHours = Math.min(hoursPaid, rawPenalty)
  const bands = splitPaidHours({ workDate: input.workDate, hoursPaid, penaltyHours })
  const overtimeHours = roundHalfUpCents(bands.overtimeFirstHours + bands.overtimeAfterHours)
  const workedOt = overtimeHoursFromWorked(hoursWorked, input.workDate)
  const mealAllowance = workedOt + 1e-9 >= MEAL_ALLOWANCE_OT_HOURS ? MEAL_ALLOWANCE : 0
  const cribMissed = workedOt + 1e-9 >= CRIB_AFTER_OT_HOURS && input.cribTaken === false
  const cribExtraHours = cribMissed ? CRIB_MISSED_MINUTES / 60 : 0
  const faresAmount =
    input.faresDay && input.snapshot.faresApplicable
      ? roundHalfUpCents(input.snapshot.dailyFares && input.snapshot.dailyFares > 0 ? input.snapshot.dailyFares : FARES_TRAVEL_ALLOWANCE)
      : 0
  const lafhaDays = Math.max(0, Number(input.lafhaDays) || 0)
  const vehicleKm = Math.max(0, Number(input.vehicleKm) || 0)
  const ordinaryPayRate = input.snapshot.payRateUsed
  const otFirstPayRate = overtimeFirstRate(ordinaryPayRate)
  const otAfterPayRate = overtimeAfterRate(ordinaryPayRate)
  const penaltyPayRate = mealPenaltyRate(ordinaryPayRate)
  const ordinaryChargeRate = input.snapshot.chargeRateUsed
  const wages = roundHalfUpCents(
    bands.ordinaryHours * ordinaryPayRate +
      bands.overtimeFirstHours * otFirstPayRate +
      bands.overtimeAfterHours * otAfterPayRate +
      bands.penaltyHours * penaltyPayRate +
      cribExtraHours * ordinaryPayRate,
  )
  return {
    hoursWorked,
    hoursPaid,
    ordinaryHours: bands.ordinaryHours,
    overtimeFirstHours: bands.overtimeFirstHours,
    overtimeAfterHours: bands.overtimeAfterHours,
    penaltyHours: bands.penaltyHours,
    overtimeHours,
    mealAllowance,
    cribMissed,
    cribExtraHours,
    faresAmount,
    lafhaDays,
    lafhaAmount: roundHalfUpCents(lafhaDays * LIVING_AWAY_ALLOWANCE),
    vehicleKm,
    vehicleAmount: roundHalfUpCents(vehicleKm * OWN_VEHICLE_PER_KM),
    weekdayOt: weekdayOtApplies(input.workDate),
    weekendOrHoliday: !weekdayOtApplies(input.workDate),
    workThrough,
    ordinaryPayRate,
    otFirstPayRate,
    otAfterPayRate,
    penaltyPayRate,
    ordinaryChargeRate,
    otFirstChargeRate: overtimeFirstRate(ordinaryChargeRate),
    otAfterChargeRate: overtimeAfterRate(ordinaryChargeRate),
    penaltyChargeRate: mealPenaltyRate(ordinaryChargeRate),
    wages,
    chargeHours: hoursPaid,
  }
}

export function splitFromSheet(sheet: Timesheet, faresDay = 0): PaySplit | { error: string } {
  if (!sheet.rateSnapshot) return { error: sheet.workerName + " on " + sheet.workDate + " has no locked rate." }
  return splitTimesheetPay({
    workDate: sheet.workDate,
    start: sheet.start,
    finish: sheet.finish,
    breakMinutes: sheet.breakMinutes,
    breakStart: sheet.breakStart,
    laterBreakStart: sheet.laterBreakStart,
    hoursWorked: sheet.totalHours,
    workThrough: sheet.workThrough,
    cribTaken: sheet.cribTaken,
    lafhaDays: sheet.lafhaDays,
    vehicleKm: sheet.vehicleKm,
    snapshot: sheet.rateSnapshot,
    faresDay,
  })
}

export function allowanceSummary(split: PaySplit): string[] {
  const lines: string[] = []
  if (split.overtimeHours > 0) lines.push(split.overtimeHours.toFixed(1) + " h overtime")
  if (split.penaltyHours > 0) lines.push(split.penaltyHours.toFixed(1) + " h meal-break penalty")
  if (split.mealAllowance > 0) lines.push("Meal allowance $" + split.mealAllowance.toFixed(2))
  if (split.cribMissed) lines.push("Crib break missed (+20 min)")
  if (split.lafhaAmount > 0) lines.push("Living away $" + split.lafhaAmount.toFixed(2))
  if (split.vehicleAmount > 0) lines.push("Own vehicle $" + split.vehicleAmount.toFixed(2))
  if (split.weekendOrHoliday) lines.push(WEEKEND_PH_NOTE)
  return lines
}

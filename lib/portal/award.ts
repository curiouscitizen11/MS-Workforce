import { roundHalfUpCents } from "@/lib/portal/rate-cards"

/**
 * Building and Construction General On-site Award MA000020 amounts from 1 July 2026.
 * Change figures here when the award updates. Weekend and public-holiday rates are not decided.
 */
export const AWARD_CODE = "MA000020"
export const AWARD_FROM = "2026-07-01"

export const CASUAL_LOADING_DIVISOR = 125
export const OT_FIRST_NUMERATOR = 175
export const OT_AFTER_NUMERATOR = 225
export const MEAL_PENALTY_NUMERATOR = 225

export const DEFAULT_CASUAL_PAY_RATE = 35.55
export const DEFAULT_CHARGE_RATE = 65

export const ORDINARY_DAY_HOURS = 8
export const OT_FIRST_BAND_HOURS = 2
export const MEAL_ALLOWANCE_OT_HOURS = 1.5
export const CRIB_AFTER_OT_HOURS = 2
export const CRIB_MISSED_MINUTES = 20

export const MEAL_ALLOWANCE = 19.74
export const FARES_TRAVEL_ALLOWANCE = 22.41
export const LIVING_AWAY_ALLOWANCE = 102.92
export const OWN_VEHICLE_PER_KM = 1

export const SCHEDULED_MEAL_BREAK = "12:00"
export const WORK_THROUGH_AFTER_HOURS = 5
export const SHORT_SHIFT_HOURS = 4
export const AUTO_BREAK_AT_HOURS = 8

export const WEEKEND_PH_NOTE =
  "Weekend and public-holiday rates are not decided. Those days stay on the ordinary charge and pay rates until Marek sets them."

export function awardHourly(baseRate: number, numerator: number): number {
  if (!(baseRate > 0)) return 0
  return roundHalfUpCents((baseRate * numerator) / CASUAL_LOADING_DIVISOR)
}

export function overtimeFirstRate(baseRate: number): number {
  return awardHourly(baseRate, OT_FIRST_NUMERATOR)
}

export function overtimeAfterRate(baseRate: number): number {
  return awardHourly(baseRate, OT_AFTER_NUMERATOR)
}

export function mealPenaltyRate(baseRate: number): number {
  return awardHourly(baseRate, MEAL_PENALTY_NUMERATOR)
}

export function exampleCasualOtFirst(): number {
  return overtimeFirstRate(DEFAULT_CASUAL_PAY_RATE)
}

export function exampleCasualOtAfter(): number {
  return overtimeAfterRate(DEFAULT_CASUAL_PAY_RATE)
}

export function exampleChargeOtFirst(): number {
  return overtimeFirstRate(DEFAULT_CHARGE_RATE)
}

export function exampleChargeOtAfter(): number {
  return overtimeAfterRate(DEFAULT_CHARGE_RATE)
}

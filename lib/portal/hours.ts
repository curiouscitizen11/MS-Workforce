import {
  AUTO_BREAK_AT_HOURS,
  SCHEDULED_MEAL_BREAK,
  SHORT_SHIFT_HOURS,
  WORK_THROUGH_AFTER_HOURS,
} from "@/lib/portal/award"

export function parseTime(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

export const STANDARD_BREAK_MINUTES = 30
export const BREAK_PRESET_MINUTES = [0, 30] as const
const SHORT_SHIFT_MINUTES = SHORT_SHIFT_HOURS * 60
const WORK_THROUGH_AFTER_MINUTES = WORK_THROUGH_AFTER_HOURS * 60
const AUTO_BREAK_AT_MINUTES = AUTO_BREAK_AT_HOURS * 60

export const WORK_THROUGH_CHOICES = ["voluntary", "host-required"] as const
export type WorkThroughChoice = (typeof WORK_THROUGH_CHOICES)[number]

export const CLIENT_BREAK_RULES = ["none", "auto30at8"] as const
export type ClientBreakRule = (typeof CLIENT_BREAK_RULES)[number]

export function breakPresetLabel(minutes: number): string {
  if (minutes === 0) return "No break (0 min)"
  return minutes + " min"
}

export function shiftSpanMinutes(start: string, finish: string): number | null {
  const startMin = parseTime(start)
  const finishMin = parseTime(finish)
  if (startMin === null || finishMin === null) return null
  const span = finishMin - startMin
  return span > 0 ? span : null
}

/** Any shift with a valid span may be submitted with no unpaid break. */
export function shiftAllowsNoBreak(start: string, finish: string): boolean {
  return shiftSpanMinutes(start, finish) !== null
}

export function defaultBreakMinutes(start: string, finish: string, breakRule: ClientBreakRule = "none"): number {
  const span = shiftSpanMinutes(start, finish)
  if (span === null) return STANDARD_BREAK_MINUTES
  if (span <= SHORT_SHIFT_MINUTES) return 0
  if (breakRule === "auto30at8" && span >= AUTO_BREAK_AT_MINUTES) return STANDARD_BREAK_MINUTES
  return STANDARD_BREAK_MINUTES
}

export function needsWorkThroughChoice(start: string, finish: string, breakMinutes: number): boolean {
  const span = shiftSpanMinutes(start, finish)
  return span !== null && span > WORK_THROUGH_AFTER_MINUTES && breakMinutes === 0
}

export function isWorkThroughChoice(value: unknown): value is WorkThroughChoice {
  return value === "voluntary" || value === "host-required"
}

export function workThroughLabel(choice?: string | null): string {
  if (choice === "voluntary") return "I chose to work through my meal break; I was not asked to"
  if (choice === "host-required") return "The builder/site required me to work through my meal break"
  return ""
}

export function applyBreakPreset(
  minutes: number,
  currentBreakStart?: string,
  shift?: { start: string; finish: string },
): { breakMinutes: number; breakStart: string; warning: string | null } {
  const requested = (BREAK_PRESET_MINUTES as readonly number[]).includes(minutes) ? minutes : STANDARD_BREAK_MINUTES
  if (requested === 0 && shift && !shiftAllowsNoBreak(shift.start, shift.finish)) {
    return {
      breakMinutes: STANDARD_BREAK_MINUTES,
      breakStart: currentBreakStart || SCHEDULED_MEAL_BREAK,
      warning: "Enter start and finish before choosing no break.",
    }
  }
  return {
    breakMinutes: requested,
    breakStart: requested === 0 ? "" : currentBreakStart || SCHEDULED_MEAL_BREAK,
    warning: null,
  }
}

export function breakChoiceProblem(input: {
  start: string
  finish: string
  breakMinutes: number
  breakStart?: string
  workThrough?: string | null
}): string | null {
  const startMin = parseTime(input.start)
  const finishMin = parseTime(input.finish)
  if (startMin === null || finishMin === null) return null
  const span = finishMin - startMin
  if (span <= 0) return null
  const minutes = input.breakMinutes
  if (minutes !== 0 && minutes !== STANDARD_BREAK_MINUTES) {
    return "Choose no break, or a 30-minute unpaid break."
  }
  if (needsWorkThroughChoice(input.start, input.finish, minutes) && !isWorkThroughChoice(input.workThrough)) {
    return "This shift is over 5 hours with no break. Choose whether you worked through by choice, or because the site required it."
  }
  if (minutes === 0) return null
  const breakStart = (input.breakStart || "").trim()
  if (!breakStart) return "Enter the break start time."
  const breakMin = parseTime(breakStart)
  if (breakMin === null) return "Enter the break start as a time, like 12:00."
  if (breakMin % 15 !== 0) return "Use 15-minute steps for the break start."
  if (breakMin < startMin || breakMin + STANDARD_BREAK_MINUTES > finishMin) {
    return "The break needs to start during the shift and finish before you clock off."
  }
  return null
}

export function formatBreak(minutes: number, breakStart?: string, workThrough?: string | null): string {
  if (minutes === 0) {
    const choice = workThroughLabel(workThrough)
    return choice ? "No break · " + choice : "No break"
  }
  if (minutes === STANDARD_BREAK_MINUTES) {
    return breakStart ? "30-minute break from " + breakStart : "30-minute break"
  }
  return minutes + " min"
}

export function paidHours(
  start: string,
  finish: string,
  breakMinutes: number,
): { ok: true; hours: number } | { ok: false; error: string } {
  const startMin = parseTime(start)
  const finishMin = parseTime(finish)
  if (startMin === null || finishMin === null) {
    return { ok: false, error: "Enter start and finish as times, like 07:00." }
  }
  if (!Number.isFinite(breakMinutes) || breakMinutes < 0 || breakMinutes > 600) {
    return { ok: false, error: "Enter the unpaid break in minutes." }
  }
  const span = finishMin - startMin
  if (span <= 0) {
    return { ok: false, error: "Finish time needs to be after the start time." }
  }
  const paid = span - breakMinutes
  if (paid <= 0) {
    return { ok: false, error: "The break is as long as the shift. Check the times." }
  }
  const hours = Math.round((paid / 60) * 100) / 100
  return { ok: true, hours }
}

export type HoursWarning = { level: "warn" | "confirm"; message: string }

/** Ties a signature to the hours and break choice it was drawn for. */
export function hoursSignStamp(input: {
  start: string
  finish: string
  breakMinutes: number
  breakStart?: string
  workThrough?: string | null
}) {
  const minutes = Number(input.breakMinutes)
  const breakStart = minutes === 0 ? "" : (input.breakStart || "").trim()
  const workThrough = minutes === 0 && isWorkThroughChoice(input.workThrough) ? input.workThrough : ""
  return input.start + "|" + input.finish + "|" + String(minutes) + "|" + breakStart + "|" + workThrough
}

export function onQuarterHour(value: string): boolean {
  const minutes = parseTime(value)
  return minutes !== null && minutes % 15 === 0
}

export function formatHours(hours: number): string {
  return hours.toFixed(1)
}

export function hoursWarnings(hours: number): HoursWarning[] {
  const warnings: HoursWarning[] = []
  if (hours > 12) {
    warnings.push({ level: "confirm", message: "That's more than 12 hours. Confirm the times before you hand the phone over." })
  } else if (hours > 10) {
    warnings.push({ level: "warn", message: "That's more than 10 hours. Check the times with your supervisor." })
  }
  if (hours < 4) {
    warnings.push({ level: "confirm", message: "That's under 4 hours. Confirm the times before you hand the phone over." })
  }
  return warnings
}

export function scheduledMealBreakStart(start: string, finish: string, recorded?: string): string {
  const recordedStart = (recorded || "").trim()
  if (recordedStart && parseTime(recordedStart) !== null) return recordedStart
  const startMin = parseTime(start)
  const finishMin = parseTime(finish)
  const noon = parseTime(SCHEDULED_MEAL_BREAK)
  if (startMin !== null && finishMin !== null && noon !== null && noon >= startMin && noon < finishMin) {
    return SCHEDULED_MEAL_BREAK
  }
  if (startMin === null) return SCHEDULED_MEAL_BREAK
  const fallback = startMin + WORK_THROUGH_AFTER_MINUTES
  const hour = Math.floor(fallback / 60)
  const minute = fallback % 60
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0")
}

export function mealPenaltyHours(input: {
  start: string
  finish: string
  breakMinutes: number
  breakStart?: string
  laterBreakStart?: string
  workThrough?: string | null
}): number {
  if (input.workThrough !== "host-required" || input.breakMinutes !== 0) return 0
  const startMin = parseTime(input.start)
  const finishMin = parseTime(input.finish)
  if (startMin === null || finishMin === null || finishMin <= startMin) return 0
  const scheduled = parseTime(scheduledMealBreakStart(input.start, input.finish, input.breakStart))
  if (scheduled === null) return 0
  const later = parseTime((input.laterBreakStart || "").trim())
  const until = later !== null && later > scheduled && later < finishMin ? later : finishMin
  const from = Math.max(scheduled, startMin)
  if (until <= from) return 0
  return Math.round(((until - from) / 60) * 100) / 100
}

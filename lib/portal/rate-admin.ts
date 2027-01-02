import { newId } from "@/lib/portal/id"
import { sensitiveMessage } from "@/lib/portal/privacy"
import {
  builderNameProblem,
  parseDate,
  parseOptionalMoney,
  parsePositiveMoney,
  placementRefProblem,
} from "@/lib/portal/rate-cards"
import type { Store } from "@/lib/portal/store"
import {
  RATE_CARD_LEVELS,
  type Builder,
  type Placement,
  type RateCard,
  type RateCardLevel,
} from "@/lib/portal/types"

type Fail = { ok: false; error: string }
type Ok<T> = { ok: true } & T

function fail(error: string): Fail {
  return { ok: false, error }
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : ""
}

function sensitiveFields(values: Array<string | undefined>): string | null {
  for (const value of values) {
    if (value && sensitiveMessage(value)) return sensitiveMessage(value)
  }
  return null
}

export async function saveBuilder(
  store: Store,
  input: { id?: string; name: string; notes?: string },
): Promise<Ok<{ builder: Builder }> | Fail> {
  const name = text(input.name)
  const notes = text(input.notes)
  const problem = builderNameProblem(name)
  if (problem) return fail(problem)
  const sensitive = sensitiveFields([name, notes])
  if (sensitive) return fail(sensitive)
  const existing = input.id ? await store.builders.get(input.id) : null
  const builder: Builder = {
    id: existing?.id || newId("bld"),
    name,
    ...(notes ? { notes } : {}),
    ...(existing?.poNumber ? { poNumber: existing.poNumber } : {}),
    ...(existing?.breakRule ? { breakRule: existing.breakRule } : {}),
    ...(existing?.billFares ? { billFares: true } : {}),
  }
  await store.builders.save(builder)
  return { ok: true, builder }
}

export async function saveClientSettings(
  store: Store,
  input: { id: string; breakRule?: string; billFares?: boolean },
): Promise<Ok<{ builder: Builder }> | Fail> {
  const existing = await store.builders.get(input.id)
  if (!existing) return fail("That builder was not found.")
  const breakRule = input.breakRule === "auto30at8" ? "auto30at8" : "none"
  const builder: Builder = {
    ...existing,
    breakRule,
    billFares: Boolean(input.billFares),
  }
  await store.builders.save(builder)
  return { ok: true, builder }
}

export async function savePlacement(
  store: Store,
  input: {
    id?: string
    placementRef: string
    builderId: string
    role: string
    siteName?: string
    suburb?: string
    startDate?: string
    endDate?: string
    rateToClientText?: string
    rateToWorkerText?: string
    workerIds?: string[]
  },
): Promise<Ok<{ placement: Placement }> | Fail> {
  const placementRef = text(input.placementRef)
  const role = text(input.role)
  const builderId = text(input.builderId)
  const refProblem = placementRefProblem(placementRef)
  if (refProblem) return fail(refProblem)
  if (!role) return fail("Enter the role.")
  const builder = await store.builders.get(builderId)
  if (!builder) return fail("Choose a builder for this placement.")
  const startDate = parseDate(input.startDate, "Start date", false)
  if (typeof startDate === "string" && startDate.includes("must")) return fail(startDate)
  const endDate = parseDate(input.endDate, "End date", false)
  if (typeof endDate === "string" && endDate.includes("must")) return fail(endDate)
  const sensitive = sensitiveFields([
    placementRef,
    role,
    input.siteName,
    input.suburb,
    input.rateToClientText,
    input.rateToWorkerText,
  ])
  if (sensitive) return fail(sensitive)
  const clash = (await store.placements.all()).find(
    (row) => row.placementRef === placementRef && row.id !== input.id,
  )
  if (clash) return fail("That placement ID is already saved.")
  const existing = input.id ? await store.placements.get(input.id) : null
  const placement: Placement = {
    id: existing?.id || newId("plc"),
    placementRef,
    builderId,
    role,
  }
  if (text(input.siteName)) placement.siteName = text(input.siteName)
  if (text(input.suburb)) placement.suburb = text(input.suburb)
  if (typeof startDate === "string") placement.startDate = startDate
  if (typeof endDate === "string") placement.endDate = endDate
  if (text(input.rateToClientText)) placement.rateToClientText = text(input.rateToClientText)
  if (text(input.rateToWorkerText)) placement.rateToWorkerText = text(input.rateToWorkerText)
  if (input.workerIds?.length) placement.workerIds = input.workerIds
  await store.placements.save(placement)
  return { ok: true, placement }
}

export async function saveRateCard(
  store: Store,
  input: Record<string, unknown>,
): Promise<Ok<{ card: RateCard }> | Fail> {
  const level = text(input.level) as RateCardLevel
  if (!RATE_CARD_LEVELS.includes(level)) return fail("Choose placement, client or role/worker.")
  const role = text(input.role)
  if (!role) return fail("Enter the role.")
  const payRate = parsePositiveMoney(input.payRate, "Pay rate")
  if (typeof payRate === "string") return fail(payRate)
  const chargeRate = parsePositiveMoney(input.chargeRate, "Charge rate")
  if (typeof chargeRate === "string") return fail(chargeRate)
  const startDate = parseDate(input.startDate, "Start date", true)
  if (typeof startDate !== "string" || startDate.includes("must") || startDate.includes("required")) {
    return fail(typeof startDate === "string" ? startDate : "Start date is required")
  }
  const endDate = parseDate(input.endDate, "End date", false)
  if (typeof endDate === "string" && (endDate.includes("must") || endDate.includes("required"))) return fail(endDate)
  if (typeof endDate === "string" && endDate < startDate) return fail("The end date cannot be before the start date.")

  const optionalRates: Array<[keyof RateCard, unknown, string]> = [
    ["dailyFares", input.dailyFares, "Daily fares"],
    ["saturdayChargeRate", input.saturdayChargeRate, "Saturday charge rate"],
    ["sundayChargeRate", input.sundayChargeRate, "Sunday charge rate"],
    ["publicHolidayChargeRate", input.publicHolidayChargeRate, "Public holiday charge rate"],
    ["overtimeChargeRate", input.overtimeChargeRate, "Overtime charge rate"],
    ["workersCompPercent", input.workersCompPercent, "Workers compensation %"],
    ["superPercent", input.superPercent, "Super %"],
  ]
  const extras: Partial<RateCard> = {}
  for (const [key, value, label] of optionalRates) {
    const parsed = parseOptionalMoney(value, label)
    if (typeof parsed === "string") return fail(parsed)
    if (parsed !== undefined) extras[key] = parsed as never
  }

  const faresApplicable = input.faresApplicable === true || input.faresApplicable === "true" || input.faresApplicable === "on"
  const placementId = text(input.placementId)
  const placementRef = text(input.placementRef)
  const builderId = text(input.builderId)
  const workerId = text(input.workerId)
  if (level === "placement") {
    const placement = placementId
      ? await store.placements.get(placementId)
      : (await store.placements.all()).find((row) => row.placementRef === placementRef) || null
    if (!placement) return fail("Choose the placement this override belongs to.")
    extras.placementId = placement.id
    extras.placementRef = placement.placementRef
    extras.builderId = placement.builderId
  }
  if (level === "client") {
    if (!(await store.builders.get(builderId))) return fail("Choose the builder for this client default.")
    extras.builderId = builderId
  }
  if (level === "role-worker" && workerId) {
    const worker = await store.workers.get(workerId)
    if (!worker || worker.role !== "worker") return fail("Choose a worker for this worker default.")
    extras.workerId = workerId
  }

  const agreedBy = text(input.agreedBy)
  const agreedOn = parseDate(input.agreedOn, "Agreed on", false)
  if (typeof agreedOn === "string" && (agreedOn.includes("must") || agreedOn.includes("required"))) return fail(agreedOn)
  const sensitive = sensitiveFields([role, agreedBy, placementRef])
  if (sensitive) return fail(sensitive)

  const id = text(input.id)
  const existing = id ? await store.rateCards.get(id) : null
  const card: RateCard = {
    id: existing?.id || newId("rate"),
    level,
    role,
    payRate,
    chargeRate,
    faresApplicable,
    startDate,
    ...extras,
  }
  if (typeof endDate === "string") card.endDate = endDate
  if (agreedBy) card.agreedBy = agreedBy
  if (typeof agreedOn === "string") card.agreedOn = agreedOn
  await store.rateCards.save(card)
  return { ok: true, card }
}

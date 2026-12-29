import type { Builder, Placement, RateCard, RateCardLevel, RateSnapshot, Timesheet } from "@/lib/portal/types"

export type RateLookup = {
  workDate: string
  workerId: string
  placementRef: string
  role: string
}

export type ResolvedRate = {
  card: RateCard
  source: RateCardLevel
  payRateUsed: number
  chargeRateUsed: number
  faresApplicable: boolean
}

export type RateResolveResult = { ok: true; rate: ResolvedRate } | { ok: false; error: string }

const DATE = /^\d{4}-\d{2}-\d{2}$/

export function roundHalfUpCents(amount: number): number {
  if (!Number.isFinite(amount)) return 0
  return Math.round(amount * 100) / 100
}

export function weekdayIndex(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

export function rateInForce(card: RateCard, workDate: string): boolean {
  if (!DATE.test(card.startDate) || !DATE.test(workDate)) return false
  if (card.startDate > workDate) return false
  if (card.endDate && card.endDate < workDate) return false
  return true
}

function sameRole(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase()
}

function usable(card: RateCard): boolean {
  return card.payRate > 0 && card.chargeRate > 0
}

function newest(cards: RateCard[]): RateCard | null {
  if (!cards.length) return null
  return [...cards].sort((left, right) => {
    if (left.startDate !== right.startDate) return right.startDate.localeCompare(left.startDate)
    const leftAgreed = left.agreedOn || ""
    const rightAgreed = right.agreedOn || ""
    if (leftAgreed !== rightAgreed) return rightAgreed.localeCompare(leftAgreed)
    return right.id.localeCompare(left.id)
  })[0]
}

function chargeForDate(card: RateCard, workDate: string): number {
  const day = weekdayIndex(workDate)
  if (day === 6 && card.saturdayChargeRate && card.saturdayChargeRate > 0) return card.saturdayChargeRate
  if (day === 0 && card.sundayChargeRate && card.sundayChargeRate > 0) return card.sundayChargeRate
  return card.chargeRate
}

function placementMatches(card: RateCard, lookup: RateLookup, placement: Placement | null): boolean {
  if (card.level !== "placement") return false
  if (placement && card.placementId && card.placementId === placement.id) return true
  const ref = (card.placementRef || "").trim()
  return Boolean(ref) && ref === lookup.placementRef.trim()
}

function clientMatches(card: RateCard, lookup: RateLookup, placement: Placement | null): boolean {
  if (card.level !== "client" || !placement) return false
  if (!card.builderId || card.builderId !== placement.builderId) return false
  return sameRole(card.role, lookup.role || placement.role)
}

function roleWorkerMatches(card: RateCard, lookup: RateLookup): boolean {
  if (card.level !== "role-worker") return false
  if (card.workerId) return card.workerId === lookup.workerId && (!card.role.trim() || sameRole(card.role, lookup.role))
  return sameRole(card.role, lookup.role)
}

export function resolveRateCard(
  lookup: RateLookup,
  cards: RateCard[],
  placements: Placement[],
): RateResolveResult {
  const workDate = lookup.workDate
  if (!DATE.test(workDate)) return { ok: false, error: "The work date is missing, so the rate cannot be locked." }
  const placement =
    placements.find((row) => row.placementRef.trim() === lookup.placementRef.trim()) || null
  const live = cards.filter((card) => usable(card) && rateInForce(card, workDate))

  const placementCard = newest(live.filter((card) => placementMatches(card, lookup, placement)))
  if (placementCard) return found(placementCard, "placement", workDate)

  const clientCard = newest(live.filter((card) => clientMatches(card, lookup, placement)))
  if (clientCard) return found(clientCard, "client", workDate)

  const workerCards = live.filter((card) => card.level === "role-worker" && card.workerId === lookup.workerId)
  const workerCard = newest(workerCards.filter((card) => roleWorkerMatches(card, lookup)))
  if (workerCard) return found(workerCard, "role-worker", workDate)

  const roleCard = newest(live.filter((card) => card.level === "role-worker" && !card.workerId && roleWorkerMatches(card, lookup)))
  if (roleCard) return found(roleCard, "role-worker", workDate)

  return {
    ok: false,
    error: "No rate card found for this timesheet. Add a placement, client or role rate before approving. Rates are never treated as zero.",
  }
}

function found(card: RateCard, source: RateCardLevel, workDate: string): RateResolveResult {
  return {
    ok: true,
    rate: {
      card,
      source,
      payRateUsed: card.payRate,
      chargeRateUsed: chargeForDate(card, workDate),
      faresApplicable: Boolean(card.faresApplicable),
    },
  }
}

export function snapshotFromRate(rate: ResolvedRate, snapshotAt: string): RateSnapshot {
  const card = rate.card
  const snapshot: RateSnapshot = {
    payRateUsed: rate.payRateUsed,
    chargeRateUsed: rate.chargeRateUsed,
    faresApplicable: rate.faresApplicable,
    rateSource: rate.source,
    snapshotAt,
    rateCardId: card.id,
  }
  if (rate.faresApplicable && card.dailyFares !== undefined) snapshot.dailyFares = card.dailyFares
  if (card.workersCompPercent !== undefined) snapshot.workersCompPercent = card.workersCompPercent
  if (card.superPercent !== undefined) snapshot.superPercent = card.superPercent
  if (card.saturdayChargeRate !== undefined) snapshot.saturdayChargeRate = card.saturdayChargeRate
  if (card.sundayChargeRate !== undefined) snapshot.sundayChargeRate = card.sundayChargeRate
  if (card.publicHolidayChargeRate !== undefined) snapshot.publicHolidayChargeRate = card.publicHolidayChargeRate
  if (card.overtimeChargeRate !== undefined) snapshot.overtimeChargeRate = card.overtimeChargeRate
  return snapshot
}

export function freezeSnapshot(existing: RateSnapshot | undefined, next: RateSnapshot): RateSnapshot {
  return existing ? existing : next
}

export function lookupFromTimesheet(sheet: Timesheet, role: string): RateLookup {
  return {
    workDate: sheet.workDate,
    workerId: sheet.workerId,
    placementRef: sheet.placementRef,
    role,
  }
}

export function parsePositiveMoney(value: unknown, label: string): number | string {
  const number = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN
  if (!Number.isFinite(number)) return label + " must be a number"
  if (number <= 0) return label + " must be greater than zero"
  return roundHalfUpCents(number)
}

export function parseOptionalMoney(value: unknown, label: string): number | string | undefined {
  if (value === undefined || value === null || value === "") return undefined
  return parsePositiveMoney(value, label)
}

export function parseDate(value: unknown, label: string, required: boolean): string | string | undefined {
  if (value === undefined || value === null || value === "") {
    return required ? label + " is required" : undefined
  }
  if (typeof value !== "string" || !DATE.test(value.trim())) return label + " must be a date"
  return value.trim()
}

export function builderNameProblem(name: string): string | null {
  if (!name.trim()) return "Enter the builder name."
  if (name.trim().length > 120) return "Keep the builder name shorter."
  return null
}

export function placementRefProblem(ref: string): string | null {
  if (!ref.trim()) return "Enter the placement ID."
  if (ref.trim().length > 40) return "Keep the placement ID shorter."
  return null
}

export function findBuilder(builders: Builder[], id: string): Builder | null {
  return builders.find((row) => row.id === id) || null
}

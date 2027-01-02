import { formatAuNumericDate, sydneyToday } from "@/lib/portal/dates"
import type { Store } from "@/lib/portal/store"
import type { Builder, BuilderAccount, Placement, Worker } from "@/lib/portal/types"

export type BuilderPlacementView = {
  id: string
  placementRef: string
  workers: string[]
  role: string
  site: string
  startDate: string
  status: string
}

const PRIVATE_KEYS = [
  "rateToClientText",
  "rateToWorkerText",
  "mobile",
  "email",
  "address",
  "dob",
  "phone",
  "tfn",
  "bank",
  "super",
] as const

/** First name plus last initial, for example Sam L. Never a full surname. */
export function workerShortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return "Worker"
  if (parts.length === 1) return parts[0]
  const last = parts[parts.length - 1]
  return parts[0] + " " + last.charAt(0).toUpperCase() + "."
}

export function placementIsActive(placement: Pick<Placement, "status" | "endDate">, today: string): boolean {
  if (placement.status === "Ended" || placement.status === "Cancelled") return false
  if (placement.endDate && placement.endDate < today) return false
  return true
}

export function placementStatusLabel(placement: Pick<Placement, "status" | "startDate" | "endDate">, today: string): string {
  if (!placementIsActive(placement, today)) return placement.status === "Cancelled" ? "Cancelled" : "Ended"
  if (placement.startDate && placement.startDate > today) return "Starting soon"
  return "Active"
}

function siteLabel(placement: Placement): string {
  const site = (placement.siteName || "").trim()
  const suburb = (placement.suburb || "").trim()
  if (site && suburb && site !== suburb) return site + ", " + suburb
  return site || suburb || "Site to be confirmed"
}

export function toBuilderPlacementView(
  placement: Placement,
  workers: Worker[],
  today: string,
): BuilderPlacementView {
  const names = (placement.workerIds || [])
    .map((id) => workers.find((worker) => worker.id === id && worker.role === "worker"))
    .filter((worker): worker is Worker => Boolean(worker))
    .map((worker) => workerShortName(worker.name))
  return {
    id: placement.id,
    placementRef: placement.placementRef,
    workers: names.length ? names : ["Worker to be confirmed"],
    role: placement.role,
    site: siteLabel(placement),
    startDate: placement.startDate ? formatAuNumericDate(placement.startDate) : "Date to be confirmed",
    status: placementStatusLabel(placement, today),
  }
}

export function builderViewLooksSafe(view: BuilderPlacementView): boolean {
  const blob = JSON.stringify(view).toLowerCase()
  return PRIVATE_KEYS.every((key) => !blob.includes(key))
}

/**
 * Active placements for one builder only. The builder id must come from the
 * signed-in account, never from the request.
 */
export async function activePlacementsForBuilder(
  store: Store,
  builderId: string,
  today = sydneyToday(),
): Promise<BuilderPlacementView[]> {
  if (!builderId) return []
  const [rows, workers] = await Promise.all([store.placements.forBuilder(builderId), store.workers.all()])
  return rows
    .filter((placement) => placement.builderId === builderId && placementIsActive(placement, today))
    .sort((left, right) => (left.startDate || "").localeCompare(right.startDate || "") || left.placementRef.localeCompare(right.placementRef))
    .map((placement) => toBuilderPlacementView(placement, workers, today))
}

/** Returns the placement only when it belongs to this builder. Guessed ids from another builder return null. */
export async function placementForBuilder(
  store: Store,
  builderId: string,
  placementId: string,
  today = sydneyToday(),
): Promise<BuilderPlacementView | null> {
  if (!builderId || !placementId) return null
  const placement = await store.placements.get(placementId)
  if (!placement || placement.builderId !== builderId) return null
  if (!placementIsActive(placement, today)) return null
  const workers = await store.workers.all()
  return toBuilderPlacementView(placement, workers, today)
}

export async function loadBuilderHome(store: Store, account: BuilderAccount, today = sydneyToday()) {
  const builder = await store.builders.get(account.builderId)
  if (!builder || account.status !== "Active" || account.builderId !== builder.id) return null
  const placements = await activePlacementsForBuilder(store, account.builderId, today)
  return { builder, account, placements }
}

export function builderOwnsPlacement(builderId: string, placement: Placement | null): boolean {
  return Boolean(builderId && placement && placement.builderId === builderId)
}

export type { Builder }

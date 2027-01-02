import { allowanceSummary, splitFromSheet } from "@/lib/portal/pay-split"
import { formatAuNumericDate } from "@/lib/portal/dates"
import { formatBreak, formatHours } from "@/lib/portal/hours"
import { datesInWeek, weekContaining } from "@/lib/portal/pay"
import { workerShortName } from "@/lib/portal/builder-portal"
import type { Store } from "@/lib/portal/store"
import type { Placement, Timesheet } from "@/lib/portal/types"

export type BuilderTimesheetStatus = "submitted" | "supervisor-signed" | "approved"

export type BuilderTimesheetView = {
  id: string
  worker: string
  date: string
  workDate: string
  start: string
  finish: string
  breakLabel: string
  hours: string
  overtimeHours: string
  allowances: string[]
  status: BuilderTimesheetStatus
  statusLabel: string
  supervisorName: string
  signaturePng?: string
  signedAt: string
  site: string
  placementRef: string
  payWeek: string
}

const PRIVATE_SNIPPETS = ["payRate", "chargeRate", "rateSnapshot", "mobile", "address", "dateOfBirth", "tfn", "bankAccount", "superFund"]

export function builderTimesheetStatus(sheet: Timesheet): BuilderTimesheetStatus {
  if (sheet.status === "Approved") return "approved"
  if (sheet.signaturePng || sheet.status === "Confirmed by phone") return "supervisor-signed"
  return "submitted"
}

export function builderTimesheetStatusLabel(status: BuilderTimesheetStatus): string {
  if (status === "approved") return "Approved"
  if (status === "supervisor-signed") return "Supervisor-signed"
  return "Submitted"
}

function siteOf(sheet: Timesheet, placement?: Placement | null): string {
  const site = (sheet.siteName || placement?.siteName || "").trim()
  const suburb = (sheet.suburb || placement?.suburb || "").trim()
  if (site && suburb && site !== suburb) return site + ", " + suburb
  return site || suburb || "Site"
}

export function toBuilderTimesheetView(sheet: Timesheet, placement?: Placement | null): BuilderTimesheetView {
  const status = builderTimesheetStatus(sheet)
  const split = sheet.rateSnapshot ? splitFromSheet(sheet) : null
  const overtimeHours = split && !("error" in split) ? split.overtimeHours : Math.max(0, sheet.totalHours - 8)
  const allowances = split && !("error" in split) ? allowanceSummary(split) : []
  return {
    id: sheet.id,
    worker: workerShortName(sheet.workerName),
    date: formatAuNumericDate(sheet.workDate),
    workDate: sheet.workDate,
    start: sheet.start,
    finish: sheet.finish,
    breakLabel: formatBreak(sheet.breakMinutes, sheet.breakStart, sheet.workThrough),
    hours: formatHours(sheet.totalHours),
    overtimeHours: formatHours(overtimeHours),
    allowances,
    status,
    statusLabel: builderTimesheetStatusLabel(status),
    supervisorName: sheet.supervisorName || "",
    signaturePng: sheet.signaturePng,
    signedAt: sheet.approvedAt || sheet.workerConfirmedAt || "",
    site: siteOf(sheet, placement),
    placementRef: sheet.placementRef,
    payWeek: sheet.payWeek || weekContaining(sheet.workDate).label,
  }
}

export function builderTimesheetViewLooksSafe(view: BuilderTimesheetView): boolean {
  const blob = JSON.stringify(view).toLowerCase()
  return PRIVATE_SNIPPETS.every((key) => !blob.includes(key.toLowerCase()))
}

async function placementsForBuilder(store: Store, builderId: string): Promise<Placement[]> {
  if (!builderId) return []
  return (await store.placements.forBuilder(builderId)).filter((row) => row.builderId === builderId)
}

export async function timesheetsForBuilder(
  store: Store,
  builderId: string,
  payWeek?: string,
  site?: string,
): Promise<BuilderTimesheetView[]> {
  const placements = await placementsForBuilder(store, builderId)
  const refs = new Set(placements.map((row) => row.placementRef))
  const sheets = (await store.timesheets.all()).filter((sheet) => refs.has(sheet.placementRef) && sheet.status !== "Draft")
  const week = payWeek || ""
  return sheets
    .filter((sheet) => {
      if (week && (sheet.payWeek || weekContaining(sheet.workDate).label) !== week) return false
      if (site && siteOf(sheet, placements.find((row) => row.placementRef === sheet.placementRef)) !== site) return false
      return true
    })
    .sort((left, right) => left.workDate.localeCompare(right.workDate) || left.workerName.localeCompare(right.workerName))
    .map((sheet) => toBuilderTimesheetView(sheet, placements.find((row) => row.placementRef === sheet.placementRef)))
}

export async function timesheetForBuilder(store: Store, builderId: string, timesheetId: string): Promise<BuilderTimesheetView | null> {
  if (!builderId || !timesheetId) return null
  const sheet = await store.timesheets.get(timesheetId)
  if (!sheet || sheet.status === "Draft") return null
  const placement = (await store.placements.all()).find((row) => row.placementRef === sheet.placementRef)
  if (!placement || placement.builderId !== builderId) return null
  return toBuilderTimesheetView(sheet, placement)
}

export async function builderWeekSites(store: Store, builderId: string, payWeek: string): Promise<string[]> {
  const rows = await timesheetsForBuilder(store, builderId, payWeek)
  return Array.from(new Set(rows.map((row) => row.site))).sort()
}

export function weekDates(payWeek: string): string[] {
  const start = payWeek.split(" to ")[0] || payWeek
  return datesInWeek(weekContaining(start))
}

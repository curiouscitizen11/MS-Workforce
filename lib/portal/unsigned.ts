import { daysBetween } from "@/lib/portal/dates"
import { formatHours } from "@/lib/portal/hours"

export type UnsignedTone = "calm" | "amber" | "red"
export type UnsignedSource = "shift-offer" | "placement"

/** Amber from 2 days after the shift. Red from 7 days. */
export function unsignedTone(daysSince: number): UnsignedTone {
  if (daysSince >= 7) return "red"
  if (daysSince >= 2) return "amber"
  return "calm"
}

export function daysSinceLabel(days: number): string {
  if (days === 1) return "1 day"
  return days + " days"
}

/** A signature, an approval, or a phone confirmation closes the unsigned list. Awaiting sign-off stays open. */
export function timesheetCountsAsSigned(sheet: { status?: string; signaturePng?: string }): boolean {
  if (sheet.status === "Approved" || sheet.status === "Confirmed by phone") return true
  return Boolean(sheet.signaturePng)
}

export type UnsignedShift = {
  source: UnsignedSource
  id: string
  workerId: string
  workerName: string
  date: string
  builderOrSite: string
  /** Accepted shift offer, or a placement whose date has been worked. */
  accepted: boolean
}

export type UnsignedTimesheet = {
  id: string
  workerId: string
  workDate: string
  offerId?: string
  placementRef?: string
  status?: string
  signaturePng?: string
}

export type UnsignedRow = {
  key: string
  source: UnsignedSource
  sourceId: string
  workerId: string
  workerName: string
  date: string
  builderOrSite: string
  daysSince: number
  tone: UnsignedTone
  timesheetId?: string
  action: "open" | "chase"
}

function sheetMatches(shift: UnsignedShift, sheet: UnsignedTimesheet): boolean {
  if (sheet.workerId !== shift.workerId || sheet.workDate !== shift.date) return false
  if (shift.source === "shift-offer") return !sheet.offerId || sheet.offerId === shift.id
  return !sheet.placementRef || sheet.placementRef === shift.id
}

/**
 * Accepted shifts on or before today with no signed timesheet.
 * Shift offers and placements are both accepted. The same worker, date and site is one row.
 * Oldest first.
 */
export function unsignedShifts(input: {
  shifts: UnsignedShift[]
  timesheets: UnsignedTimesheet[]
  today: string
}): UnsignedRow[] {
  const groups = new Map<string, UnsignedShift[]>()
  for (const shift of input.shifts) {
    if (!shift.accepted) continue
    if (!/^\d{4}-\d{2}-\d{2}$/.test(shift.date) || shift.date > input.today) continue
    const site = shift.builderOrSite.trim() || "Site"
    const key = shift.workerId + "|" + shift.date + "|" + site.toLowerCase()
    const list = groups.get(key) || []
    list.push({ ...shift, builderOrSite: site })
    groups.set(key, list)
  }

  const rows: UnsignedRow[] = []
  for (const [key, shifts] of groups) {
    const matched = input.timesheets.filter((sheet) => shifts.some((shift) => sheetMatches(shift, sheet)))
    if (matched.some((sheet) => timesheetCountsAsSigned(sheet))) continue
    const open = matched.find((sheet) => sheet.id)
    const chase = shifts.find((shift) => shift.source === "shift-offer") || shifts[0]
    const daysSince = Math.max(0, daysBetween(chase.date, input.today))
    rows.push({
      key,
      source: chase.source,
      sourceId: chase.id,
      workerId: chase.workerId,
      workerName: chase.workerName,
      date: chase.date,
      builderOrSite: chase.builderOrSite,
      daysSince,
      tone: unsignedTone(daysSince),
      timesheetId: open?.id,
      action: open ? "open" : "chase",
    })
  }

  rows.sort((a, b) => b.daysSince - a.daysSince || a.date.localeCompare(b.date) || a.workerName.localeCompare(b.workerName, "en"))
  return rows
}

export function includeInThursdaySiteEmail(status: string | undefined): boolean {
  return status === "Approved" || status === "Awaiting sign-off" || status === "Confirmed by phone"
}

export function siteHoursEmailLine(sheet: {
  workerName: string
  workDate: string
  totalHours: number
  status?: string
  supervisorName?: string
}): string {
  const base = sheet.workerName + " · " + sheet.workDate + " · " + formatHours(sheet.totalHours) + " hours"
  if (sheet.status === "Awaiting sign-off") {
    const name = sheet.supervisorName?.trim() || "name not given"
    return base + " · supervisor not available (" + name + "). Please confirm these hours."
  }
  if (sheet.status === "Confirmed by phone") return base + " · confirmed by phone"
  return base + " · signed by " + (sheet.supervisorName || "supervisor")
}

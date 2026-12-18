import { asTicketInputs, isHeld, isMarkedExpired } from "@/lib/portal/compliance"
import { sensitiveFindings } from "@/lib/portal/privacy"
import { addMonths, daysBetween, formatAuDate, parseCalendarDate } from "@/lib/portal/dates"
import { heldLicenceExpiries } from "@/lib/portal/ticket-photos"
import { TICKET_LABELS, type Worker } from "@/lib/portal/types"

/** Credentials due inside this many days, plus anything already expired, appear on the admin page. */
export const LIST_WINDOW_DAYS = 60

/** The Monday email lists credentials due inside this many days. Expired items stay in the existing check list. */
export const EMAIL_WINDOW_DAYS = 30

/** Amber on the page. Teal is anything further out that is still inside the 60-day list. */
export const SOON_DAYS = 14

/**
 * Optional date on the Notion Workers database.
 * The portal already stores this on the worker. If the property is missing, or a worker has no date, the visa row is skipped.
 */
export const VISA_EXPIRY_PROPERTY = "Visa expiry"

/** Optional select on the Notion Workers database. A missing property is skipped. */
export const VISA_TYPE_PROPERTY = "Visa type"

/** Existing text column on the Notion Workers database. A missing or blank value is skipped. */
export const VISA_CONDITIONS_PROPERTY = "Visa conditions"

/** Older optional name. Used only when "Visa conditions" is not on the page. */
const WORK_LIMITATION_FALLBACK = "Work limitation"

export const EXPIRING_PAGE_PATH = "/portal/admin/expiring"

export type ExpiryTone = "expired" | "soon" | "later"

export type ExpiryFilter = "all" | "expired" | "14"

export type ExpiryRow = {
  workerId: string
  workerName: string
  item: string
  date: string
  daysLeft: number
  tone: ExpiryTone
  /** Set only on a visa row, and only when the optional field is present. */
  visaType?: string
  workLimitation?: string
}

type ExpiryWorker = Pick<
  Worker,
  | "id"
  | "role"
  | "name"
  | "tickets"
  | "visaExpiry"
  | "visaType"
  | "visaConditions"
  | "inductionPassed"
  | "otherTicketsHeld"
  | "licenceChecks"
>

export function expiryTone(daysLeft: number): ExpiryTone {
  if (daysLeft < 0) return "expired"
  if (daysLeft <= SOON_DAYS) return "soon"
  return "later"
}

export function daysLeftText(daysLeft: number): string {
  if (daysLeft < 0) {
    const ago = Math.abs(daysLeft)
    return ago === 1 ? "1 day ago" : ago + " days ago"
  }
  if (daysLeft === 0) return "Today"
  if (daysLeft === 1) return "1 day left"
  return daysLeft + " days left"
}

export function expiryFilter(value: string | undefined): ExpiryFilter {
  if (value === "expired" || value === "14") return value
  return "all"
}

export function filterExpiring(rows: ExpiryRow[], filter: ExpiryFilter): ExpiryRow[] {
  if (filter === "expired") return rows.filter((row) => row.daysLeft < 0)
  if (filter === "14") return rows.filter((row) => row.daysLeft >= 0 && row.daysLeft <= SOON_DAYS)
  return rows
}

/** Due 12 months after the induction or quiz date already stored. A missing date is skipped. */
export function inductionRefreshDue(passed: string | null | undefined): string | null {
  const date = parseCalendarDate(passed || "")
  if (!date) return null
  return addMonths(date, 12)
}

function notionDate(value: unknown): string | null {
  if (typeof value === "string") return parseCalendarDate(value)
  if (!value || typeof value !== "object") return null
  const record = value as { date?: { start?: unknown } | null; start?: unknown }
  const start = record.date && typeof record.date === "object" ? record.date.start : record.start
  if (typeof start !== "string") return null
  return parseCalendarDate(start)
}

const NO_LIMIT = new Set(["no limit", "no work limit", "no limitation", "none", "unlimited", "n/a", "na"])

/** A real restriction. "No limit" and a blank value do not count. */
export function hasWorkLimit(value: string | null | undefined): boolean {
  const text = (value || "").trim().toLowerCase().replace(/\s+/g, " ")
  if (!text) return false
  return !NO_LIMIT.has(text)
}

/** Keep a short plain-English label. Skip grant numbers, passport numbers, and tax or bank details. */
export function plainVisaLabel(value: string | null | undefined): string | null {
  const text = (value || "").replace(/\s+/g, " ").trim()
  if (!text || text.length > 160) return null
  if (sensitiveFindings(text).length) return null
  const digits = text.replace(/\s/g, "")
  if (/^\d{2,}$/.test(digits)) return null
  if (/\d{8,}/.test(digits)) return null
  if (/\b[A-Z]{1,2}\d{6,9}\b/i.test(text)) return null
  return text
}

function notionLabel(value: unknown): string | null {
  if (typeof value === "string") return plainVisaLabel(value)
  if (typeof value === "number") return null
  if (!value || typeof value !== "object") return null
  const record = value as {
    select?: { name?: unknown } | null
    name?: unknown
    rich_text?: { plain_text?: unknown; text?: { content?: unknown } }[]
  }
  if (record.select && typeof record.select === "object" && typeof record.select.name === "string") {
    return plainVisaLabel(record.select.name)
  }
  if (typeof record.name === "string" && !Array.isArray(record.rich_text)) return plainVisaLabel(record.name)
  if (Array.isArray(record.rich_text)) {
    const joined = record.rich_text
      .map((part) => {
        if (typeof part?.plain_text === "string") return part.plain_text
        if (typeof part?.text?.content === "string") return part.text.content
        return ""
      })
      .join("")
    return plainVisaLabel(joined)
  }
  return null
}

/**
 * Optional visa type.
 * Uses the worker value when it is set. Otherwise reads the named Notion property.
 * A missing property, a blank value, or an ID number is skipped. This never throws.
 */
export function optionalVisaField(input: {
  direct?: string | null
  property: string
  notionProperties?: Record<string, unknown> | null
}): string | null {
  const own = plainVisaLabel(input.direct)
  if (own) return own
  const properties = input.notionProperties
  if (!properties || !Object.prototype.hasOwnProperty.call(properties, input.property)) return null
  try {
    return notionLabel(properties[input.property])
  } catch {
    return null
  }
}

function readNotionLabel(properties: Record<string, unknown>, name: string): string | null {
  if (!Object.prototype.hasOwnProperty.call(properties, name)) return null
  try {
    return notionLabel(properties[name])
  } catch {
    return null
  }
}

/**
 * Work limit text from the existing "Visa conditions" column.
 * If that column is absent, an optional "Work limitation" value is used. A blank value is skipped.
 */
export function optionalWorkLimitation(input: {
  visaConditions?: string | null
  notionProperties?: Record<string, unknown> | null
}): string | null {
  const own = plainVisaLabel(input.visaConditions)
  if (own) return own
  const properties = input.notionProperties
  if (!properties) return null
  if (Object.prototype.hasOwnProperty.call(properties, VISA_CONDITIONS_PROPERTY)) {
    return readNotionLabel(properties, VISA_CONDITIONS_PROPERTY)
  }
  return readNotionLabel(properties, WORK_LIMITATION_FALLBACK)
}

/**
 * Visa date from the worker record. When that field is blank, an optional Notion date property can fill it.
 * A missing property, a blank value, or a value that is not a date is skipped. This never throws.
 */
export function optionalVisaExpiry(input: {
  visaExpiry?: string | null
  notionProperties?: Record<string, unknown> | null
}): string | null {
  const direct = parseCalendarDate(input.visaExpiry || "")
  if (direct) return direct
  const properties = input.notionProperties
  if (!properties || !Object.prototype.hasOwnProperty.call(properties, VISA_EXPIRY_PROPERTY)) return null
  return notionDate(properties[VISA_EXPIRY_PROPERTY])
}

function consider(
  rows: ExpiryRow[],
  worker: ExpiryWorker,
  item: string,
  date: string | null,
  today: string,
  windowDays: number,
  visa?: { visaType?: string | null; workLimitation?: string | null },
) {
  if (!date) return
  const daysLeft = daysBetween(today, date)
  if (daysLeft > windowDays) return
  const row: ExpiryRow = {
    workerId: worker.id,
    workerName: worker.name,
    item,
    date,
    daysLeft,
    tone: expiryTone(daysLeft),
  }
  if (visa?.visaType) row.visaType = visa.visaType
  if (visa?.workLimitation) row.workLimitation = visa.workLimitation
  rows.push(row)
}

export function expiringCredentials(workers: ExpiryWorker[], today: string, windowDays = LIST_WINDOW_DAYS): ExpiryRow[] {
  const rows: ExpiryRow[] = []
  for (const worker of workers) {
    if (worker.role !== "worker") continue
    for (const ticket of asTicketInputs(worker.tickets)) {
      if (!isHeld(ticket.type, ticket.status) && !isMarkedExpired(ticket.status)) continue
      consider(rows, worker, TICKET_LABELS[ticket.type], parseCalendarDate(ticket.expiry || ""), today, windowDays)
    }
    for (const extra of heldLicenceExpiries(worker)) {
      consider(rows, worker, extra.label, parseCalendarDate(extra.expiry || ""), today, windowDays)
    }
    consider(rows, worker, "Visa", optionalVisaExpiry({ visaExpiry: worker.visaExpiry }), today, windowDays, {
      visaType: optionalVisaField({ direct: worker.visaType, property: VISA_TYPE_PROPERTY }),
      workLimitation: optionalWorkLimitation({ visaConditions: worker.visaConditions }),
    })
    consider(rows, worker, "Induction refresh", inductionRefreshDue(worker.inductionPassed), today, windowDays)
  }
  rows.sort((a, b) => a.daysLeft - b.daysLeft || a.workerName.localeCompare(b.workerName, "en-AU") || a.item.localeCompare(b.item, "en-AU"))
  return rows
}

export function expiringWithinDays(rows: ExpiryRow[], maxDays: number): ExpiryRow[] {
  return rows.filter((row) => row.daysLeft >= 0 && row.daysLeft <= maxDays)
}

export function expiryEmailLine(row: ExpiryRow): string {
  const parts = [row.workerName, row.item, formatAuDate(row.date), daysLeftText(row.daysLeft)]
  if (row.visaType) parts.push(row.visaType)
  if (row.workLimitation) parts.push(row.workLimitation)
  return parts.join(" — ")
}

/**
 * Existing "Workers to check" lines stay as they are.
 * The new section lists tickets, visas and induction refresh due in the next 30 days, plus a link to the page.
 * Returns null when there is nothing to send.
 */
export function weeklyTicketCheckBody(flagged: string[], upcoming: ExpiryRow[], pageUrl: string): string | null {
  if (!flagged.length && !upcoming.length) return null
  const parts: string[] = []
  if (flagged.length) parts.push("Workers to check:\n\n" + flagged.join("\n"))
  const lines = upcoming.length ? upcoming.map(expiryEmailLine).join("\n") : "Nothing expires in the next 30 days."
  parts.push("Expiring in the next 30 days\n\n" + lines)
  parts.push("Open the list: " + pageUrl)
  return parts.join("\n\n")
}

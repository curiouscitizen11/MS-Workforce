import { addDays, formatDate, formatTime, mondayOf, parseCalendarDate } from "@/lib/portal/dates"

export type VisaPeriod = "day" | "week" | "fortnight"

export type VisaHoursLimit = {
  hours: number
  period: VisaPeriod
}

const PERIOD: Record<string, VisaPeriod> = {
  day: "day",
  daily: "day",
  week: "week",
  weekly: "week",
  fortnight: "fortnight",
  fortnightly: "fortnight",
}

const PERIOD_CAP: Record<VisaPeriod, number> = {
  day: 24,
  week: 168,
  fortnight: 336,
}

const OPEN_LIMIT = /\b(no limit|no work limit|no hour limit|unlimited|no restriction|no restrictions)\b/i

function hoursThenPeriod(): RegExp {
  return /(?<!\d)(\d{1,3}(?:\.\d{1,2})?)(?!\d)\s*(?:hours?|hrs?)\s*(?:\/|(?:per|a|an|each)\s+)(day|daily|week|weekly|fortnight|fortnightly)\b/gi
}

function periodThenHours(): RegExp {
  return /\b(day|daily|week|weekly|fortnight|fortnightly)\b\s+(?:limit|maximum|max|cap)\s+(?:of\s+|is\s+)?(?<!\d)(\d{1,3}(?:\.\d{1,2})?)(?!\d)\s*(?:hours?|hrs?)\b/gi
}

const LONG_NUMBER = /\d{5,}/
const PASSPORT_LIKE = /\b[A-Za-z]{1,2}\d{6,}\b/

export type RosterOffer = {
  id: string
  workerId: string
  status: string
  shiftDate: string
  expectedHours?: number
  startTime?: string
  siteName?: string
  suburb?: string
}

export type RosterWorker = {
  id: string
  name: string
  role: string
  visaType?: string
  visaConditions?: string
}

export type VisaNote = {
  visaType?: string
  visaConditions?: string
}

export type RosterShift = {
  id: string
  label: string
  time: string
  hours: number
}

export type RosterDay = {
  date: string
  dow: string
  day: string
  today: boolean
  shifts: RosterShift[]
}

export type RosterRow = {
  workerId: string
  name: string
  visaType?: string
  weekHours: number
  limitLabel: string | null
  warning: string | null
  days: RosterDay[]
}

export type RosterBoard = {
  monday: string
  days: string[]
  label: string
  current: boolean
  today: string
  rows: RosterRow[]
}

export function rosterHourWords(hours: number): string {
  const rounded = Math.round(hours * 100) / 100
  const text = Number.isInteger(rounded) ? String(rounded) : String(rounded)
  return text + (rounded === 1 ? " hour" : " hours")
}

export function limitLabel(limit: VisaHoursLimit): string {
  const period = limit.period === "day" ? "a day" : limit.period === "week" ? "a week" : "a fortnight"
  return rosterHourWords(limit.hours) + " " + period
}

/** A visa type label safe to show. Long numbers and passport-like tokens are left off. */
export function publicVisaType(value: string | undefined | null): string | undefined {
  const text = (value || "").replace(/\s+/g, " ").trim()
  if (!text) return undefined
  if (LONG_NUMBER.test(text) || PASSPORT_LIKE.test(text)) return undefined
  return text
}

function remember(found: Map<string, VisaHoursLimit>, hoursRaw: string, periodRaw: string) {
  const period = PERIOD[periodRaw.toLowerCase()]
  const hours = Number(hoursRaw)
  if (!period || !Number.isFinite(hours) || hours < 0 || hours > PERIOD_CAP[period]) return
  const key = hours + ":" + period
  if (!found.has(key)) found.set(key, { hours, period })
}

/**
 * Read one hours limit from visa conditions text.
 * A missing figure, two different figures, or an open-ended phrase next to a figure is not a limit.
 */
export function parseVisaHoursLimit(text: string | undefined | null): VisaHoursLimit | null {
  if (!text || !text.trim()) return null
  const found = new Map<string, VisaHoursLimit>()
  for (const match of text.matchAll(hoursThenPeriod())) remember(found, match[1], match[2])
  for (const match of text.matchAll(periodThenHours())) remember(found, match[2], match[1])
  if (found.size !== 1) return null
  if (OPEN_LIMIT.test(text)) return null
  return [...found.values()][0]
}

export function rosterWeek(today: string, requested?: string | null): { monday: string; days: string[]; today: string; current: boolean } {
  const parsedToday = parseCalendarDate(today) || today
  const currentMonday = mondayOf(parsedToday) || parsedToday
  const asked = requested ? mondayOf(requested) : null
  const monday = asked || currentMonday
  const days = [0, 1, 2, 3, 4, 5, 6].map((offset) => addDays(monday, offset))
  return { monday, days, today: parsedToday, current: monday === currentMonday }
}

export function rosterWeekLabel(monday: string): string {
  const sunday = addDays(monday, 6)
  const start = part(monday)
  const end = part(sunday)
  if (start.year === end.year && start.month === end.month) return start.day + "–" + end.day + " " + start.monthName + " " + start.year
  if (start.year === end.year) return start.day + " " + start.monthName + " – " + end.day + " " + end.monthName + " " + start.year
  return start.day + " " + start.monthName + " " + start.year + " – " + end.day + " " + end.monthName + " " + end.year
}

function part(iso: string) {
  const [year, month, day] = iso.split("-").map(Number)
  const monthName = new Intl.DateTimeFormat("en-AU", { month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)))
  return { year, month, day, monthName }
}

function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts[0] || ""
  return parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1]
}

function countableHours(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0
  return value
}

function hoursBetween(offers: RosterOffer[], from: string, to: string): number {
  const total = offers.reduce((sum, offer) => {
    if (offer.shiftDate < from || offer.shiftDate > to) return sum
    return sum + countableHours(offer.expectedHours)
  }, 0)
  return Math.round(total * 100) / 100
}

export function visaHoursWarning(limit: VisaHoursLimit | null, offers: RosterOffer[], monday: string): string | null {
  if (!limit) return null
  const sunday = addDays(monday, 6)
  if (limit.period === "week") {
    const counted = hoursBetween(offers, monday, sunday)
    if (counted <= limit.hours) return null
    return rosterHourWords(counted) + " rostered this week. Limit is " + limitLabel(limit) + "."
  }
  if (limit.period === "day") {
    const over = [0, 1, 2, 3, 4, 5, 6]
      .map((offset) => addDays(monday, offset))
      .map((date) => ({ date, hours: hoursBetween(offers, date, date) }))
      .filter((day) => day.hours > limit.hours)
    if (!over.length) return null
    const listed = joinList(over.map((day) => formatDate(day.date) + " (" + rosterHourWords(day.hours) + ")"))
    return "Over the daily limit on " + listed + ". Limit is " + limitLabel(limit) + "."
  }
  let worst = 0
  for (let offset = -13; offset <= 6; offset += 1) {
    const start = addDays(monday, offset)
    const end = addDays(start, 13)
    if (end < monday || start > sunday) continue
    worst = Math.max(worst, hoursBetween(offers, start, end))
  }
  if (worst <= limit.hours) return null
  return rosterHourWords(worst) + " rostered in 14 days. Limit is " + limitLabel(limit) + "."
}

function shiftLabel(offer: RosterOffer): string {
  const site = offer.siteName?.trim()
  const suburb = offer.suburb?.trim()
  return site || suburb || "Shift"
}

function dayHeading(iso: string): { dow: string; day: string } {
  const [year, month, day] = iso.split("-").map(Number)
  const dow = new Intl.DateTimeFormat("en-AU", { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)))
  return { dow, day: String(day) }
}

function acceptedFor(offers: RosterOffer[], workerId: string): RosterOffer[] {
  return offers.filter((offer) => offer.workerId === workerId && offer.status === "Accepted")
}

export function buildRoster(input: {
  workers: RosterWorker[]
  offers: RosterOffer[]
  monday: string
  today: string
  notes?: Map<string, VisaNote>
}): RosterBoard {
  const week = rosterWeek(input.today, input.monday)
  const rows = input.workers
    .filter((worker) => worker.role === "worker")
    .map((worker) => {
      const note = input.notes?.get(worker.id)
      const visaType = publicVisaType(note && "visaType" in note ? note.visaType : worker.visaType)
      const conditions = note && "visaConditions" in note ? note.visaConditions : worker.visaConditions
      const limit = parseVisaHoursLimit(conditions)
      const shifts = acceptedFor(input.offers, worker.id)
      const warning = visaHoursWarning(limit, shifts, week.monday)
      const days = week.days.map((date) => {
        const heading = dayHeading(date)
        const onDay = shifts
          .filter((offer) => offer.shiftDate === date)
          .sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""))
          .map((offer) => ({
            id: offer.id,
            label: shiftLabel(offer),
            time: offer.startTime ? formatTime(offer.startTime) : "",
            hours: countableHours(offer.expectedHours),
          }))
        return { date, dow: heading.dow, day: heading.day, today: date === week.today, shifts: onDay }
      })
      return {
        workerId: worker.id,
        name: worker.name,
        visaType,
        weekHours: hoursBetween(shifts, week.monday, addDays(week.monday, 6)),
        limitLabel: limit && !warning ? limitLabel(limit) : null,
        warning,
        days,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en") || a.workerId.localeCompare(b.workerId))
  return {
    monday: week.monday,
    days: week.days,
    label: rosterWeekLabel(week.monday),
    current: week.current,
    today: week.today,
    rows,
  }
}

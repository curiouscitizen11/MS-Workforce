/** NSW public holidays used only to flag draft invoice lines. Not an award engine. */
const NSW_PUBLIC_HOLIDAYS = new Set([
  "2026-01-01",
  "2026-01-26",
  "2026-04-03",
  "2026-04-04",
  "2026-04-05",
  "2026-04-06",
  "2026-04-25",
  "2026-04-27",
  "2026-06-08",
  "2026-10-05",
  "2026-12-25",
  "2026-12-26",
  "2026-12-28",
  "2027-01-01",
  "2027-01-26",
  "2027-03-26",
  "2027-03-27",
  "2027-03-28",
  "2027-03-29",
  "2027-04-25",
  "2027-04-26",
  "2027-06-14",
  "2027-10-04",
  "2027-12-25",
  "2027-12-26",
  "2027-12-27",
  "2027-12-28",
])

export function isNswPublicHoliday(isoDate: string): boolean {
  return NSW_PUBLIC_HOLIDAYS.has(isoDate)
}

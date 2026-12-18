import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { RosterBoard } from "@/components/portal/RosterBoard"
import { mondayOf, sydneyToday } from "@/lib/portal/dates"
import {
  buildRoster,
  parseVisaHoursLimit,
  publicVisaType,
  rosterWeek,
  rosterWeekLabel,
  visaHoursWarning,
  type RosterOffer,
  type RosterWorker,
} from "@/lib/portal/roster"
import { buildSeed } from "@/lib/portal/seed"
import { readVisaPage, visaNotesByWorker } from "@/lib/portal/visa-notes"

const monday = "2026-12-14"
const today = "2026-12-18"

function offer(partial: Partial<RosterOffer> & Pick<RosterOffer, "id" | "shiftDate">): RosterOffer {
  return {
    workerId: "w-priya",
    status: "Accepted",
    expectedHours: 8,
    startTime: "07:00",
    siteName: "Parramatta blockwork",
    suburb: "Parramatta",
    ...partial,
  }
}

function weekOf(hours: number, workerId = "w-priya"): RosterOffer[] {
  return [0, 1, 2, 3, 4, 5, 6].map((offset) =>
    offer({
      id: workerId + "-" + offset,
      workerId,
      shiftDate: "2026-12-" + String(14 + offset),
      expectedHours: hours,
    }),
  )
}

const priya: RosterWorker = {
  id: "w-priya",
  name: "Priya Shah",
  role: "worker",
  visaType: "Student (500)",
  visaConditions: "48 hrs per fortnight in term",
}

describe("roster week", () => {
  it("starts on Monday and keeps Sunday in that week", () => {
    expect(mondayOf("2026-12-14")).toBe("2026-12-14")
    expect(mondayOf("2026-12-18")).toBe("2026-12-14")
    expect(mondayOf("2026-12-20")).toBe("2026-12-14")
    expect(mondayOf("2026-12-21")).toBe("2026-12-21")
    expect(mondayOf("nope")).toBeNull()
    expect(rosterWeek(today).days).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ])
    expect(rosterWeek(today, "2026-12-16")).toMatchObject({ monday: "2026-12-14", current: true })
    expect(rosterWeek(today, "2026-12-22")).toMatchObject({ monday: "2026-12-21", current: false })
    expect(rosterWeek(today, "nope").monday).toBe(monday)
    expect(rosterWeekLabel(monday)).toBe("14–20 Dec 2026")
    expect(rosterWeekLabel("2026-12-28")).toBe("28 Dec 2026 – 3 Jan 2027")
  })

  it("uses the Sydney calendar day, including just before and after midnight there", () => {
    const stillSunday = new Date("2026-12-13T12:30:00.000Z")
    const mondayThere = new Date("2026-12-13T13:30:00.000Z")
    expect(sydneyToday(stillSunday)).toBe("2026-12-13")
    expect(rosterWeek(sydneyToday(stillSunday)).monday).toBe("2026-12-07")
    expect(sydneyToday(mondayThere)).toBe("2026-12-14")
    expect(rosterWeek(sydneyToday(mondayThere)).monday).toBe("2026-12-14")
    expect(rosterWeek(sydneyToday(mondayThere)).current).toBe(true)
  })
})

describe("visa hours limit", () => {
  it("reads one hours figure and leaves everything else unread", () => {
    expect(parseVisaHoursLimit("48 hrs per fortnight in term")).toEqual({ hours: 48, period: "fortnight" })
    expect(parseVisaHoursLimit("8105 48 hrs per fortnight in term")).toEqual({ hours: 48, period: "fortnight" })
    expect(parseVisaHoursLimit("48hrs/fortnight")).toEqual({ hours: 48, period: "fortnight" })
    expect(parseVisaHoursLimit("38 hours a week")).toEqual({ hours: 38, period: "week" })
    expect(parseVisaHoursLimit("weekly maximum of 38 hours")).toEqual({ hours: 38, period: "week" })
    expect(parseVisaHoursLimit("8 hours a day")).toEqual({ hours: 8, period: "day" })
    expect(parseVisaHoursLimit("48 hours a week (48 hrs/week)")).toEqual({ hours: 48, period: "week" })
    expect(parseVisaHoursLimit("0 hours a week")).toEqual({ hours: 0, period: "week" })
    expect(parseVisaHoursLimit("No limit")).toBeNull()
    expect(parseVisaHoursLimit("unlimited")).toBeNull()
    expect(parseVisaHoursLimit("Max 6 months with one employer")).toBeNull()
    expect(parseVisaHoursLimit("48 hours")).toBeNull()
    expect(parseVisaHoursLimit("8105")).toBeNull()
    expect(parseVisaHoursLimit("8105 hours a week")).toBeNull()
    expect(parseVisaHoursLimit("20 hours per week in term, 40 hours per week in breaks")).toBeNull()
    expect(parseVisaHoursLimit("20 hours per week and unlimited in breaks")).toBeNull()
    expect(parseVisaHoursLimit("40 hours a week or 48 hours a fortnight")).toBeNull()
    expect(parseVisaHoursLimit("")).toBeNull()
    expect(parseVisaHoursLimit(undefined)).toBeNull()
    expect(publicVisaType("Student (500)")).toBe("Student (500)")
    expect(publicVisaType("Working Holiday (417)")).toBe("Working Holiday (417)")
    expect(publicVisaType("Other 8392019283746")).toBeUndefined()
    expect(publicVisaType("Passport N1234567")).toBeUndefined()
  })

  it("flags only the hours that go over the read limit", () => {
    const offers = weekOf(8)
    expect(visaHoursWarning({ hours: 48, period: "fortnight" }, offers, monday)).toMatch(/56 hours rostered in 14 days/)
    expect(visaHoursWarning({ hours: 56, period: "fortnight" }, offers, monday)).toBeNull()
    expect(visaHoursWarning({ hours: 48, period: "week" }, offers, monday)).toMatch(/56 hours rostered this week/)
    expect(visaHoursWarning({ hours: 56, period: "week" }, offers, monday)).toBeNull()
    expect(visaHoursWarning({ hours: 8, period: "day" }, [offer({ id: "long", shiftDate: monday, expectedHours: 10 })], monday)).toMatch(
      /Mon, 14 Dec/,
    )
    expect(visaHoursWarning({ hours: 8, period: "day" }, [offer({ id: "ok", shiftDate: monday, expectedHours: 8 })], monday)).toBeNull()
    const previous = offer({ id: "prev", shiftDate: "2026-12-13", expectedHours: 16 })
    const quiet = [offer({ id: "one", shiftDate: monday, expectedHours: 40 })]
    expect(visaHoursWarning({ hours: 48, period: "fortnight" }, quiet, monday)).toBeNull()
    expect(visaHoursWarning({ hours: 48, period: "fortnight" }, [...quiet, previous], monday)).toMatch(/56 hours rostered in 14 days/)
    expect(visaHoursWarning({ hours: 48, period: "fortnight" }, [offer({ id: "old", shiftDate: "2026-11-30", expectedHours: 40 })], monday)).toBeNull()
    expect(visaHoursWarning(null, offers, monday)).toBeNull()
  })
})

describe("roster board", () => {
  it("lists accepted shifts only and does not repeat id numbers from the conditions text", () => {
    const worker: RosterWorker = {
      ...priya,
      visaConditions: "Grant 8392019283746. Passport N1234567. 8105 48 hrs per fortnight in term",
    }
    const board = buildRoster({
      workers: [
        worker,
        { id: "w-jordan", name: "Jordan Blake", role: "worker", visaType: "Working Holiday (417)", visaConditions: "Max 6 months with one employer" },
        { id: "w-mav", name: "Marek", role: "admin" },
        { id: "w-sam", name: "Sam Lee", role: "worker" },
      ],
      offers: [
        ...weekOf(8).map((item, index) =>
          index === 0 ? { ...item, address: "12 Smith St", sitePhone: "+61400222333" } : item,
        ),
        offer({ id: "offered", workerId: "w-sam", status: "Offered", shiftDate: "2026-12-18" }),
        offer({ id: "jordan", workerId: "w-jordan", shiftDate: monday, siteName: "Artarmon slab", suburb: "Artarmon" }),
      ],
      monday,
      today,
    })
    expect(board.rows.map((row) => row.name)).toEqual(["Jordan Blake", "Priya Shah", "Sam Lee"])
    const row = board.rows[1]
    expect(row.visaType).toBe("Student (500)")
    expect(row.weekHours).toBe(56)
    expect(row.warning).toContain("56 hours rostered in 14 days")
    expect(row.warning).toContain("48 hours a fortnight")
    expect(row.days.every((day) => day.shifts.length === 1)).toBe(true)
    expect(row.days[4].today).toBe(true)
    expect(board.rows[0].warning).toBeNull()
    expect(board.rows[0].visaType).toBe("Working Holiday (417)")
    expect(board.rows[0].limitLabel).toBeNull()
    expect(board.rows[2].weekHours).toBe(0)
    const dumped = JSON.stringify(board)
    for (const hidden of ["8392019283746", "N1234567", "8105", "Smith", "61400", "482", "Pty Ltd", "plain English"]) {
      expect(dumped).not.toContain(hidden)
    }
    const html = renderToStaticMarkup(
      createElement(RosterBoard, { label: board.label, monday: board.monday, current: false, rows: board.rows }),
    )
    expect(html).toContain("roster-wide")
    expect(html).toContain("roster-stack")
    expect(html).toContain("Monday")
    expect(html).toContain("Sunday")
    expect(html).toContain("Previous")
    expect(html).toContain("Next")
    expect(html).toContain(">This week<")
    expect(html).toContain("Over visa hours")
    expect(html).toContain('href="/portal/shifts/w-priya-0"')
    expect(html).toContain("Today")
    expect(html).not.toContain("8392019283746")
    const current = renderToStaticMarkup(
      createElement(RosterBoard, { label: board.label, monday: board.monday, current: true, rows: board.rows }),
    )
    expect(current).not.toContain(">This week<")
  })

  it("keeps a blank Notion conditions value from falling back to a guessed limit", () => {
    const notes = visaNotesByWorker(
      [{ id: "w-priya", mobile: "+61400555666", notionPageId: "page-priya" }],
      [
        {
          id: "page-other",
          mobile: "+61400111222",
          hasType: true,
          hasConditions: true,
          visaType: "Student (500)",
          visaConditions: "20 hours a week",
        },
        {
          id: "page-priya",
          mobile: "+61400999000",
          hasType: true,
          hasConditions: true,
          visaType: "Student (500)",
          visaConditions: "",
        },
      ],
    )
    const board = buildRoster({
      workers: [{ ...priya, visaConditions: "20 hours a week" }],
      offers: weekOf(8),
      monday,
      today,
      notes,
    })
    expect(board.rows[0].warning).toBeNull()
    expect(board.rows[0].visaType).toBe("Student (500)")
  })

  it("reads visa type and conditions from the Workers properties and ignores other columns", () => {
    const page = readVisaPage({
      id: "page-1",
      properties: {
        Name: { title: [{ plain_text: "Priya Shah" }] },
        Mobile: { phone_number: "0400 555 666" },
        "Visa type": { select: { name: "Student (500)" } },
        "Visa conditions": { rich_text: [{ plain_text: "48 hrs per fortnight in term" }] },
        "Visa subclass": { rich_text: [{ plain_text: "500" }] },
        Passport: { rich_text: [{ plain_text: "N1234567" }] },
      },
    })
    expect(page).toMatchObject({
      id: "page-1",
      mobile: "0400 555 666",
      hasType: true,
      hasConditions: true,
      visaType: "Student (500)",
      visaConditions: "48 hrs per fortnight in term",
    })
    expect(JSON.stringify(page)).not.toContain("N1234567")
    expect(JSON.stringify(page)).not.toContain("Visa subclass")
    const notes = visaNotesByWorker([{ id: "w-priya", mobile: "+61400555666" }], page ? [page] : [])
    const board = buildRoster({
      workers: [{ id: "w-priya", name: "Priya Shah", role: "worker" }],
      offers: weekOf(8),
      monday,
      today,
      notes,
    })
    expect(board.rows[0].warning).toContain("48 hours a fortnight")
    expect(board.rows[0].visaType).toBe("Student (500)")
    const missing = readVisaPage({ id: "page-2", properties: { Mobile: { phone_number: "+61400555666" } } })
    const kept = visaNotesByWorker([{ id: "w-priya", mobile: "+61400555666" }], missing ? [missing] : [])
    const local = buildRoster({
      workers: [priya],
      offers: weekOf(8),
      monday,
      today,
      notes: kept,
    })
    expect(local.rows[0].warning).toContain("56 hours")
  })

  it("builds the demo week from accepted shifts", () => {
    const now = new Date("2026-12-18T01:00:00.000Z")
    const seeded = buildSeed(now)
    const day = sydneyToday(now)
    const board = buildRoster({
      workers: seeded.workers,
      offers: seeded.offers,
      monday: mondayOf(day) || day,
      today: day,
    })
    const priyaRow = board.rows.find((row) => row.workerId === "w-priya")
    const jordan = board.rows.find((row) => row.workerId === "w-jordan")
    const alex = board.rows.find((row) => row.workerId === "w-alex")
    expect(board.current).toBe(true)
    expect(priyaRow?.visaType).toBe("Student visa (subclass 500)")
    expect(priyaRow?.weekHours).toBe(64)
    expect(priyaRow?.warning).toContain("Limit is 48 hours a fortnight")
    expect(jordan?.warning).toBeNull()
    expect(jordan?.visaType).toBe("Working Holiday (417)")
    expect(jordan?.days.some((dayCell) => dayCell.shifts.some((shift) => shift.label === "Artarmon slab"))).toBe(true)
    expect(alex?.weekHours).toBe(8)
    expect(alex?.warning).toBeNull()
    expect(board.rows.some((row) => row.name === "Marek")).toBe(false)
  })
})

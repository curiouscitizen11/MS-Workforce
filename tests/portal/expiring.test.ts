import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { ExpiringList } from "@/components/portal/ExpiringList"
import { VisaFacts } from "@/components/portal/VisaFacts"
import { adminEmail } from "@/lib/portal/config"
import { addMonths } from "@/lib/portal/dates"
import {
  EMAIL_WINDOW_DAYS,
  EXPIRING_PAGE_PATH,
  daysLeftText,
  expiringCredentials,
  expiringWithinDays,
  expiryTone,
  filterExpiring,
  hasWorkLimit,
  inductionRefreshDue,
  optionalVisaExpiry,
  optionalVisaField,
  weeklyTicketCheckBody,
  optionalWorkLimitation,
  VISA_CONDITIONS_PROPERTY,
  VISA_EXPIRY_PROPERTY,
  VISA_TYPE_PROPERTY,
} from "@/lib/portal/expiring"
import { createNotify } from "@/lib/portal/notify"
import { runReminders, type Ctx } from "@/lib/portal/services"
import { createMemoryStore } from "@/lib/portal/store"
import { blankTickets, type Worker } from "@/lib/portal/types"

const TODAY = "2026-12-15"

function worker(partial: Partial<Worker> & Pick<Worker, "id" | "name">): Worker {
  return {
    role: "worker",
    mobile: "+61400000000",
    status: "Ready",
    roles: [],
    whatsappOk: false,
    privacyConsent: true,
    tickets: blankTickets(),
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  }
}

describe("expiry date maths", () => {
  it("counts days left, and marks expired, due soon and later", () => {
    expect(expiryTone(-1)).toBe("expired")
    expect(expiryTone(0)).toBe("soon")
    expect(expiryTone(14)).toBe("soon")
    expect(expiryTone(15)).toBe("later")
    expect(daysLeftText(-8)).toBe("8 days ago")
    expect(daysLeftText(-1)).toBe("1 day ago")
    expect(daysLeftText(0)).toBe("Today")
    expect(daysLeftText(1)).toBe("1 day left")
    expect(daysLeftText(18)).toBe("18 days left")
  })

  it("sets the induction refresh 12 months after the stored date", () => {
    expect(addMonths("2025-01-15", 12)).toBe("2026-01-15")
    expect(addMonths("2025-01-31", 1)).toBe("2025-02-28")
    expect(addMonths("2024-02-29", 12)).toBe("2025-02-28")
    expect(inductionRefreshDue("2025-03-31")).toBe("2026-03-31")
    expect(inductionRefreshDue("2024-02-29")).toBe("2025-02-28")
    expect(inductionRefreshDue("2025-12-15T09:00:00.000Z")).toBe("2026-12-15")
    expect(inductionRefreshDue("")).toBeNull()
    expect(inductionRefreshDue(undefined)).toBeNull()
    expect(inductionRefreshDue("not a date")).toBeNull()
  })

  it("skips a missing visa field, including a missing Notion property", () => {
    expect(VISA_EXPIRY_PROPERTY).toBe("Visa expiry")
    expect(optionalVisaExpiry({})).toBeNull()
    expect(optionalVisaExpiry({ visaExpiry: "" })).toBeNull()
    expect(optionalVisaExpiry({ visaExpiry: "nope" })).toBeNull()
    expect(optionalVisaExpiry({ notionProperties: { Name: "Priya Shah" } })).toBeNull()
    expect(optionalVisaExpiry({ notionProperties: { [VISA_EXPIRY_PROPERTY]: { date: null } } })).toBeNull()
    expect(optionalVisaExpiry({ notionProperties: { [VISA_EXPIRY_PROPERTY]: { date: { start: "2026-12-20" } } } })).toBe("2026-12-20")
    expect(optionalVisaExpiry({ visaExpiry: "18/12/2026" })).toBe("2026-12-18")

    const listed = expiringCredentials(
      [
        worker({
          id: "w-blank",
          name: "Alex Nguyen",
          visaSubclass: "482",
          tickets: { ...blankTickets(), whiteCard: { status: "Yes, I have it", number: "WC-9999", expiry: "2027-01-14" } },
        }),
      ],
      TODAY,
    )
    expect(listed.map((row) => row.item)).toEqual(["White Card"])
    expect(listed.some((row) => row.item === "Visa")).toBe(false)
    expect(JSON.stringify(listed)).not.toContain("482")
    expect(JSON.stringify(listed)).not.toContain("WC-9999")
  })

  it("reads visa type and Visa conditions when they are present, and skips them when they are missing", () => {
    expect(VISA_TYPE_PROPERTY).toBe("Visa type")
    expect(VISA_CONDITIONS_PROPERTY).toBe("Visa conditions")
    expect(optionalVisaField({ property: VISA_TYPE_PROPERTY })).toBeNull()
    expect(optionalVisaField({ property: VISA_TYPE_PROPERTY, direct: "" })).toBeNull()
    expect(optionalVisaField({ property: VISA_TYPE_PROPERTY, notionProperties: { Name: "Priya Shah" } })).toBeNull()
    expect(optionalWorkLimitation({ notionProperties: { [VISA_TYPE_PROPERTY]: { select: { name: "Student (500)" } } } })).toBeNull()
    expect(
      optionalVisaField({
        property: VISA_TYPE_PROPERTY,
        notionProperties: { [VISA_TYPE_PROPERTY]: { select: { name: "Student (500)" } } },
      }),
    ).toBe("Student (500)")
    expect(
      optionalWorkLimitation({
        notionProperties: {
          [VISA_CONDITIONS_PROPERTY]: { rich_text: [{ plain_text: "48 hrs per fortnight during study terms" }] },
        },
      }),
    ).toBe("48 hrs per fortnight during study terms")
    expect(
      optionalWorkLimitation({
        notionProperties: {
          [VISA_CONDITIONS_PROPERTY]: { rich_text: [{ plain_text: "48 hrs per fortnight during study terms" }] },
          "Work limitation": { rich_text: [{ plain_text: "Max 6 months with one employer" }] },
        },
      }),
    ).toBe("48 hrs per fortnight during study terms")
    expect(
      optionalWorkLimitation({
        notionProperties: { "Work limitation": { rich_text: [{ plain_text: "Max 6 months with one employer" }] } },
      }),
    ).toBe("Max 6 months with one employer")
    expect(optionalVisaField({ property: VISA_TYPE_PROPERTY, direct: "Temporary skill shortage" })).toBe("Temporary skill shortage")
    expect(optionalVisaField({ property: VISA_TYPE_PROPERTY, direct: "1234567890123" })).toBeNull()
    expect(optionalVisaField({ property: VISA_TYPE_PROPERTY, direct: "E1234567" })).toBeNull()
    expect(optionalWorkLimitation({ visaConditions: "TFN 123 456 789" })).toBeNull()
    expect(optionalWorkLimitation({ visaConditions: "482" })).toBeNull()
    expect(hasWorkLimit(null)).toBe(false)
    expect(hasWorkLimit("")).toBe(false)
    expect(hasWorkLimit("No limit")).toBe(false)
    expect(hasWorkLimit("48 hrs per fortnight during study terms")).toBe(true)
    expect(hasWorkLimit("Max 6 months with one employer")).toBe(true)

    const rows = expiringCredentials(
      [
        worker({
          id: "w-priya",
          name: "Priya Shah",
          visaSubclass: "482",
          visaExpiry: "2027-01-02",
          visaType: "Student visa (subclass 500)",
          visaConditions: "48 hrs per fortnight during study terms",
          passport: { ciphertext: "secret-passport", country: "India", collectedAt: "2026-01-01T00:00:00.000Z" },
          tickets: { ...blankTickets(), whiteCard: { status: "Yes, I have it", number: "WC-1", expiry: "2027-06-01" } },
        }),
        worker({
          id: "w-sam",
          name: "Sam Lee",
          visaType: "Citizen",
          visaConditions: "No limit",
          tickets: { ...blankTickets(), whiteCard: { status: "Yes, I have it" } },
        }),
        worker({
          id: "w-alex",
          name: "Alex Nguyen",
          visaExpiry: "2027-01-10",
          tickets: { ...blankTickets(), whiteCard: { status: "Yes, I have it" } },
        }),
      ],
      TODAY,
    )
    const priya = rows.find((row) => row.workerId === "w-priya" && row.item === "Visa")
    const alex = rows.find((row) => row.workerId === "w-alex" && row.item === "Visa")
    expect(priya?.visaType).toBe("Student visa (subclass 500)")
    expect(priya?.workLimitation).toBe("48 hrs per fortnight during study terms")
    expect(alex?.visaType).toBeUndefined()
    expect(alex?.workLimitation).toBeUndefined()
    expect(rows.some((row) => row.workerName === "Sam Lee" && row.item === "Visa")).toBe(false)
    expect(rows.filter((row) => row.item !== "Visa").every((row) => !row.visaType && !row.workLimitation)).toBe(true)
    const dumped = JSON.stringify(rows)
    expect(dumped).not.toContain("482")
    expect(dumped).not.toContain("secret-passport")
    expect(dumped).not.toContain("WC-1")
    expect(dumped).not.toContain("1234567890123")
  })

  it("lists tickets, visas and the induction refresh, soonest first, without personal details", () => {
    const rows = expiringCredentials(
      [
        worker({
          id: "w-priya",
          name: "Priya Shah",
          visaSubclass: "482",
          visaExpiry: "2027-02-01",
          notes: "TFN 123 456 789",
          passport: { ciphertext: "secret-passport", country: "India", collectedAt: "2026-01-01T00:00:00.000Z" },
          inductionPassed: "2025-01-01",
          tickets: {
            ...blankTickets(),
            whiteCard: { status: "Yes, I have it", number: "WC-441928", expiry: "2027-06-01" },
            firstAid: { status: "Yes, I have it", expiry: "2026-12-25" },
            driverLicence: { status: "Yes, I have it", number: "DL-123", expiry: "2026-12-09" },
            heights: { status: "No", expiry: "2026-12-01" },
          },
        }),
        worker({
          id: "w-sam",
          name: "Sam Lee",
          tickets: { ...blankTickets(), whiteCard: { status: "Yes, I have it", expiry: "2026-12-15" } },
          inductionPassed: "2025-12-27",
        }),
        worker({ id: "w-mav", role: "admin", name: "Marek", visaExpiry: "2026-12-01" }),
      ],
      TODAY,
    )
    expect(rows.map((row) => row.workerName + " " + row.item + " " + row.daysLeft + " " + row.tone)).toEqual([
      "Priya Shah Induction refresh -348 expired",
      "Priya Shah Driver licence -6 expired",
      "Sam Lee White Card 0 soon",
      "Priya Shah First aid 10 soon",
      "Sam Lee Induction refresh 12 soon",
      "Priya Shah Visa 48 later",
    ])
    expect(rows.some((row) => row.workerName === "Marek")).toBe(false)
    expect(rows.some((row) => row.item === "Work at heights")).toBe(false)
    const dumped = JSON.stringify(rows)
    expect(dumped).not.toContain("482")
    expect(dumped).not.toContain("WC-441928")
    expect(dumped).not.toContain("DL-123")
    expect(dumped).not.toContain("secret-passport")
    expect(dumped).not.toContain("TFN")
    expect(dumped).not.toContain("123 456")
    expect(filterExpiring(rows, "expired").every((row) => row.daysLeft < 0)).toBe(true)
    expect(filterExpiring(rows, "14").map((row) => row.daysLeft)).toEqual([0, 10, 12])
    expect(filterExpiring(rows, "all")).toHaveLength(rows.length)
    const emailRows = expiringWithinDays(rows, EMAIL_WINDOW_DAYS)
    expect(emailRows.map((row) => row.item)).toEqual(["White Card", "First aid", "Induction refresh"])
    expect(emailRows.some((row) => row.daysLeft < 0 || row.daysLeft > 30)).toBe(false)
    const edge = expiringCredentials(
      [
        worker({
          id: "w-edge",
          name: "Casey Morgan",
          tickets: {
            ...blankTickets(),
            whiteCard: { status: "Yes, I have it", expiry: "2027-02-13" },
            firstAid: { status: "Yes, I have it", expiry: "2027-02-14" },
          },
        }),
      ],
      TODAY,
    )
    expect(edge.map((row) => row.item + " " + row.daysLeft)).toEqual(["White Card 60"])
  })

  it("keeps the Monday worker list and adds the 30-day section with a link", () => {
    const flagged = ["Alex Nguyen: DO NOT BOOK — White card is missing"]
    const body = weeklyTicketCheckBody(
      flagged,
      [
        {
          workerId: "w-sam",
          workerName: "Sam Lee",
          item: "First aid",
          date: "2026-12-25",
          daysLeft: 10,
          tone: "soon",
        },
        {
          workerId: "w-priya",
          workerName: "Priya Shah",
          item: "Visa",
          date: "2027-01-02",
          daysLeft: 18,
          tone: "later",
          visaType: "Student visa (subclass 500)",
          workLimitation: "48 hrs per fortnight during study terms",
        },
      ],
      "https://www.msworkforce.au" + EXPIRING_PAGE_PATH,
    )
    expect(body).toBe(
      [
        "Workers to check:",
        "",
        "Alex Nguyen: DO NOT BOOK — White card is missing",
        "",
        "Expiring in the next 30 days",
        "",
        "Sam Lee — First aid — 25 Dec 2026 — 10 days left",
        "Priya Shah — Visa — 2 Jan 2027 — 18 days left — Student visa (subclass 500) — 48 hrs per fortnight during study terms",
        "",
        "Open the list: https://www.msworkforce.au/portal/admin/expiring",
      ].join("\n"),
    )
    expect(body).not.toContain("482")
    expect(weeklyTicketCheckBody([], [], "https://www.msworkforce.au" + EXPIRING_PAGE_PATH)).toBeNull()
    const onlyNew = weeklyTicketCheckBody(
      [],
      [
        {
          workerId: "w-jordan",
          workerName: "Jordan Blake",
          item: "Induction refresh",
          date: "2026-12-27",
          daysLeft: 12,
          tone: "soon",
        },
      ],
      "https://www.msworkforce.au" + EXPIRING_PAGE_PATH,
    )
    expect(onlyNew?.startsWith("Expiring in the next 30 days")).toBe(true)
    expect(onlyNew).toContain("Induction refresh")
    expect(onlyNew).not.toContain("Workers to check:")
  })

  it("renders only the name, item, date and days left", () => {
    const html = renderToStaticMarkup(
      createElement(ExpiringList, {
        filter: "all",
        rows: [
          {
            workerId: "w-priya",
            workerName: "Priya Shah",
            item: "Visa",
            date: "2027-01-02",
            daysLeft: 18,
            tone: "later",
            visaType: "Student visa (subclass 500)",
            workLimitation: "48 hrs per fortnight during study terms",
          },
          {
            workerId: "w-sam",
            workerName: "Sam Lee",
            item: "Visa",
            date: "2027-06-01",
            daysLeft: 168,
            tone: "later",
            visaType: "Citizen",
            workLimitation: "No limit",
          },
          {
            workerId: "w-priya",
            workerName: "Priya Shah",
            item: "Driver licence",
            date: "2026-12-09",
            daysLeft: -6,
            tone: "expired",
          },
        ],
      }),
    )
    expect(html).toContain("Priya Shah")
    expect(html).toContain("Visa")
    expect(html).toContain("2 Jan 2027")
    expect(html).toContain("18 days left")
    expect(html).toContain("Student visa (subclass 500)")
    expect(html).toContain("48 hrs per fortnight during study terms")
    expect(html).toContain(">Work limit<")
    expect(html).toContain("Citizen")
    expect(html).toContain("No limit")
    expect(html.split(">Work limit<").length - 1).toBe(1)
    expect(html).toContain("portal-chip-later")
    expect(html).toContain("portal-chip-expired")
    expect(html).toContain('href="/portal/admin/expiring?filter=expired"')
    expect(html).toContain('href="/portal/admin/expiring?filter=14"')
    expect(html).toContain("Next 14 days")
    expect(html).not.toContain("482")
    expect(html).not.toContain("visa number")
    expect(html).not.toContain("<form")
    const detail = renderToStaticMarkup(
      createElement(VisaFacts, {
        visaType: "Working holiday (417/462)",
        workLimitation: "Max 6 months with one employer",
        visaExpiry: "2027-03-01",
      }),
    )
    expect(detail).toContain("Working holiday (417/462)")
    expect(detail).toContain("Max 6 months with one employer")
    expect(detail).toContain(">Work limit<")
    expect(detail).not.toContain("482")
    const citizen = renderToStaticMarkup(
      createElement(VisaFacts, { visaType: "Citizen", workLimitation: "No limit" }),
    )
    expect(citizen).toContain("Citizen")
    expect(citizen).not.toContain(">Work limit<")
    const missing = renderToStaticMarkup(createElement(VisaFacts, {}))
    expect(missing).toBe("")
  })
})

describe("Monday admin email", () => {
  it("sends the existing check list plus the 30-day section", async () => {
    const monday = new Date("2026-12-13T22:00:00.000Z")
    const store = createMemoryStore({ seed: true, now: monday })
    const ctx: Ctx = { store, now: monday, mode: "mock", notify: createNotify(store, "mock") }
    await runReminders(ctx)
    const mail = (await store.notifications.all()).find((note) => note.subject === "Weekly ticket check")
    expect(mail?.to).toBe(adminEmail())
    expect(mail?.body.startsWith("Workers to check:\n\n")).toBe(true)
    const kept = mail?.body.split("\n\nExpiring in the next 30 days")[0] || ""
    expect(kept).toContain("Alex Nguyen: DO NOT BOOK — White Card is missing")
    expect(mail?.body).toContain("Expiring in the next 30 days")
    expect(mail?.body).toContain("Induction refresh")
    expect(mail?.body).toContain("Visa")
    expect(mail?.body).toContain("Student visa (subclass 500)")
    expect(mail?.body).toContain("48 hrs per fortnight during study terms")
    expect(mail?.body).not.toContain("E1234567")
    expect(mail?.body).toContain(EXPIRING_PAGE_PATH)
    expect(mail?.body).not.toContain("482")
    expect(mail?.body).not.toContain("WC-441928")
    expect(mail?.body).not.toContain("priya.shah@example.com")
  })
})

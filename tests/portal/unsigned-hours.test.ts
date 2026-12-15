import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import { UnsignedHours } from "@/components/portal/UnsignedHours"
import { timesheetReadyToSaveAway } from "@/components/portal/TimesheetForm"
import { notionTimesheetNote, notionTimesheetStatus, timesheetNotionProperties } from "@/lib/portal/notion/map"
import { createNotify } from "@/lib/portal/notify"
import {
  approveTimesheetForPay,
  chaseUnsignedShift,
  confirmTimesheetByPhone,
  runReminders,
  submitTimesheet,
  type Ctx,
} from "@/lib/portal/services"
import { createMemoryStore } from "@/lib/portal/store"
import type { Timesheet } from "@/lib/portal/types"
import {
  daysSinceLabel,
  includeInThursdaySiteEmail,
  siteHoursEmailLine,
  unsignedShifts,
  unsignedTone,
  type UnsignedShift,
  type UnsignedTimesheet,
} from "@/lib/portal/unsigned"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}))

vi.mock("@/app/portal/actions", () => ({
  chaseUnsignedHours: async () => ({ ok: true as const, already: false as const }),
  lodgeTimesheet: async () => ({ ok: false as const, error: "not used" }),
}))

const TODAY = "2026-11-12"

function shift(partial: Partial<UnsignedShift> & Pick<UnsignedShift, "id" | "date" | "source">): UnsignedShift {
  return {
    workerId: "w-sam",
    workerName: "Sam Lee",
    builderOrSite: "Brookvale frame stage",
    accepted: true,
    ...partial,
  }
}

function sheet(partial: Partial<UnsignedTimesheet> & Pick<UnsignedTimesheet, "id" | "workDate">): UnsignedTimesheet {
  return {
    workerId: "w-sam",
    ...partial,
  }
}

describe("unsigned shifts", () => {
  it("keeps accepted past shifts with no signed timesheet, oldest first", () => {
    const rows = unsignedShifts({
      today: TODAY,
      shifts: [
        shift({ id: "today", source: "shift-offer", date: TODAY }),
        shift({ id: "future", source: "shift-offer", date: "2026-11-13" }),
        shift({ id: "declined", source: "shift-offer", date: "2026-11-01", accepted: false }),
        shift({ id: "amber", source: "shift-offer", date: "2026-11-10", workerId: "w-alex", workerName: "Alex Nguyen", builderOrSite: "Manly fit-out" }),
        shift({ id: "red", source: "shift-offer", date: "2026-11-04", workerId: "w-jordan", workerName: "Jordan Blake", builderOrSite: "Artarmon slab" }),
        shift({ id: "place", source: "placement", date: "2026-11-09", workerId: "w-priya", workerName: "Priya Shah", builderOrSite: "Parramatta blockwork" }),
      ],
      timesheets: [
        sheet({ id: "signed", workDate: "2026-11-11", offerId: "gone", signaturePng: "data:image/png;base64,abc" }),
      ],
    })
    expect(rows.map((row) => row.sourceId)).toEqual(["red", "place", "amber", "today"])
    expect(rows.map((row) => row.daysSince)).toEqual([8, 3, 2, 0])
    expect(rows.map((row) => row.tone)).toEqual(["red", "amber", "amber", "calm"])
    expect(rows.every((row) => row.action === "chase")).toBe(true)
    expect(unsignedTone(1)).toBe("calm")
    expect(unsignedTone(2)).toBe("amber")
    expect(unsignedTone(6)).toBe("amber")
    expect(unsignedTone(7)).toBe("red")
    expect(daysSinceLabel(1)).toBe("1 day")
    expect(daysSinceLabel(7)).toBe("7 days")
  })

  it("drops a signed, approved or phone-confirmed sheet and opens one that is still awaiting", () => {
    const rows = unsignedShifts({
      today: TODAY,
      shifts: [
        shift({ id: "offer-signed", source: "shift-offer", date: "2026-11-10" }),
        shift({ id: "offer-approved", source: "shift-offer", date: "2026-11-09", workerName: "Alex Nguyen", workerId: "w-alex", builderOrSite: "Manly fit-out" }),
        shift({ id: "offer-phone", source: "shift-offer", date: "2026-11-08", workerName: "Jordan Blake", workerId: "w-jordan", builderOrSite: "Artarmon slab" }),
        shift({ id: "offer-away", source: "shift-offer", date: "2026-11-05", workerName: "Priya Shah", workerId: "w-priya", builderOrSite: "Parramatta blockwork" }),
        shift({ id: "P-23", source: "placement", date: "2026-11-05", workerName: "Priya Shah", workerId: "w-priya", builderOrSite: "Parramatta blockwork" }),
      ],
      timesheets: [
        sheet({ id: "ts-signed", workDate: "2026-11-10", offerId: "offer-signed", signaturePng: "data:image/png;base64,abc", status: "Submitted" }),
        sheet({ id: "ts-approved", workDate: "2026-11-09", offerId: "offer-approved", workerId: "w-alex", status: "Approved" }),
        sheet({ id: "ts-phone", workDate: "2026-11-08", offerId: "offer-phone", workerId: "w-jordan", status: "Confirmed by phone" }),
        sheet({ id: "ts-away", workDate: "2026-11-05", offerId: "offer-away", placementRef: "P-23", workerId: "w-priya", status: "Awaiting sign-off" }),
      ],
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      sourceId: "offer-away",
      timesheetId: "ts-away",
      action: "open",
      tone: "red",
      daysSince: 7,
      builderOrSite: "Parramatta blockwork",
    })
  })

  it("shows the columns, the age colours, and an open or chase link", () => {
    const html = renderToStaticMarkup(
      createElement(UnsignedHours, {
        rows: [
          {
            key: "red",
            source: "shift-offer",
            sourceId: "offer-old",
            workerId: "w-jordan",
            workerName: "Jordan Blake",
            date: "2026-11-04",
            builderOrSite: "Artarmon slab",
            daysSince: 8,
            tone: "red",
            action: "chase",
          },
          {
            key: "open",
            source: "shift-offer",
            sourceId: "offer-away",
            workerId: "w-priya",
            workerName: "Priya Shah",
            date: "2026-11-10",
            builderOrSite: "Parramatta blockwork",
            daysSince: 2,
            tone: "amber",
            timesheetId: "ts-away",
            action: "open",
          },
        ],
      }),
    )
    expect(html).toContain("Worker")
    expect(html).toContain("Date")
    expect(html).toContain("Builder or site")
    expect(html).toContain("Days since the shift")
    expect(html).toContain("Jordan Blake")
    expect(html).toContain("Artarmon slab")
    expect(html).toContain("8 days")
    expect(html).toContain("data-tone=\"red\"")
    expect(html).toContain("data-tone=\"amber\"")
    expect(html).toContain(">Chase<")
    expect(html).toContain(">Open<")
    expect(html).toContain("/portal/timesheet/ts-away")
    expect(html).not.toContain("Pty Ltd")
  })
})

describe("supervisor not available", () => {
  const now = new Date("2026-10-17T01:00:00.000Z")

  function harness() {
    const store = createMemoryStore({ seed: true, now })
    const ctx: Ctx = { store, now, mode: "mock", notify: createNotify(store, "mock") }
    return { ctx, store }
  }

  const hours = {
    workerId: "w-sam",
    offerId: "offer-sam-today",
    workDate: "2026-10-17",
    start: "07:00",
    finish: "15:30",
    breakMinutes: 30,
    breakStart: "12:00",
    tasks: "Carrying materials",
    incident: false,
    workerConfirmed: true,
    supervisorName: "Pat Riley",
    supervisorEmail: "",
    supervisorRole: "",
    supervisorConfirmed: false,
    signaturePng: "",
    supervisorAway: true,
  }

  it("saves awaiting sign-off without a signature, and keeps the Notion status on an existing option", async () => {
    expect(timesheetReadyToSaveAway({ hoursConfirmed: false, supervisorName: "Pat Riley" })).toBe(false)
    expect(timesheetReadyToSaveAway({ hoursConfirmed: true, supervisorName: "  " })).toBe(false)
    expect(timesheetReadyToSaveAway({ hoursConfirmed: true, supervisorName: "Pat Riley" })).toBe(true)

    const { ctx } = harness()
    const missing = await submitTimesheet(ctx, { ...hours, supervisorName: "  " })
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.error).toMatch(/name/i)

    const saved = await submitTimesheet(ctx, hours)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    const sheet = await ctx.store.timesheets.get(saved.id)
    expect(sheet?.status).toBe("Awaiting sign-off")
    expect(sheet?.supervisorName).toBe("Pat Riley")
    expect(sheet?.signaturePng).toBeUndefined()
    expect(sheet?.supervisorEmail).toBeUndefined()
    expect(notionTimesheetStatus(sheet?.status || "")).toBe("Submitted")
    const props = timesheetNotionProperties(sheet as Timesheet)
    expect(props.Status).toBe("Submitted")
    expect(props["Query note"]).toBe("Awaiting sign-off. Supervisor not available: Pat Riley.")
    expect(props["Supervisor email"]).toBeUndefined()
    expect(JSON.stringify(props).toLowerCase()).not.toContain("tfn")

    const blocked = await approveTimesheetForPay(ctx, "w-mav", saved.id)
    expect(blocked.ok).toBe(false)
    if (!blocked.ok) expect(blocked.error).toMatch(/confirm by phone/i)
  })

  it("lets Marek confirm by phone, then approve, without a new outside service", async () => {
    const { ctx } = harness()
    const saved = await submitTimesheet(ctx, hours)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    const worker = await confirmTimesheetByPhone(ctx, "w-sam", saved.id, "Spoke to Pat")
    expect(worker.ok).toBe(false)
    const empty = await confirmTimesheetByPhone(ctx, "w-mav", saved.id, "  ")
    expect(empty.ok).toBe(false)
    const privateNote = await confirmTimesheetByPhone(ctx, "w-mav", saved.id, "tax file 123456789")
    expect(privateNote.ok).toBe(false)
    const confirmed = await confirmTimesheetByPhone(ctx, "w-mav", saved.id, "Spoke to Pat Riley on site phone")
    expect(confirmed.ok).toBe(true)
    const sheet = await ctx.store.timesheets.get(saved.id)
    expect(sheet?.status).toBe("Confirmed by phone")
    expect(sheet?.phoneConfirmNote).toBe("Spoke to Pat Riley on site phone")
    expect(notionTimesheetNote(sheet || { status: "Confirmed by phone" })).toContain("Confirmed by phone. Spoke to Pat Riley on site phone")
    const props = timesheetNotionProperties(sheet as Timesheet)
    expect(props.Status).toBe("Submitted")
    expect(String(props["Query note"])).toContain("Confirmed by phone.")

    const approved = await approveTimesheetForPay(ctx, "w-mav", saved.id)
    expect(approved.ok).toBe(true)
    expect((await ctx.store.timesheets.get(saved.id))?.status).toBe("Approved")
    const again = await confirmTimesheetByPhone(ctx, "w-mav", saved.id, "Too late")
    expect(again.ok).toBe(false)
  })

  it("asks the worker to sign an unsigned shift, and puts awaiting hours in Thursday's site email", async () => {
    const { ctx, store } = harness()
    const chased = await chaseUnsignedShift(ctx, "w-mav", "offer-alex-late")
    expect(chased.ok).toBe(true)
    const again = await chaseUnsignedShift(ctx, "w-mav", "offer-alex-late")
    expect(again.ok).toBe(true)
    if (again.ok) expect(again.already).toBe(true)
    const notes = await store.notifications.all()
    expect(notes.filter((note) => note.subject === "Hours not signed yet" || note.body.includes("still need a signature"))).toHaveLength(1)
    expect(notes.some((note) => note.body.includes("Manly fit-out"))).toBe(true)
    const future = await chaseUnsignedShift(ctx, "w-mav", "offer-sam-open")
    expect(future.ok).toBe(false)
    const notAdmin = await chaseUnsignedShift(ctx, "w-sam", "offer-alex-late")
    expect(notAdmin.ok).toBe(false)

    expect(includeInThursdaySiteEmail("Awaiting sign-off")).toBe(true)
    expect(includeInThursdaySiteEmail("Confirmed by phone")).toBe(true)
    expect(includeInThursdaySiteEmail("Submitted")).toBe(false)
    expect(siteHoursEmailLine({ workerName: "Sam Lee", workDate: "2026-11-10", totalHours: 8, status: "Approved", supervisorName: "Pat Riley" })).toContain(
      "signed by Pat Riley",
    )
    expect(siteHoursEmailLine({ workerName: "Priya Shah", workDate: "2026-11-10", totalHours: 8, status: "Awaiting sign-off", supervisorName: "Nina Brooks" })).toContain(
      "supervisor not available (Nina Brooks). Please confirm these hours.",
    )

    const thursday = new Date("2026-11-11T21:15:00.000Z")
    const thursdayStore = createMemoryStore({ seed: true, now: thursday })
    const thursdayCtx: Ctx = { store: thursdayStore, now: thursday, mode: "mock", notify: createNotify(thursdayStore, "mock") }
    const offer = await thursdayStore.offers.get("offer-priya-away")
    if (!offer) throw new Error("missing offer")
    offer.siteEmail = "site.parramatta@example.com"
    await thursdayStore.offers.save(offer)
    const away = await thursdayStore.timesheets.get("ts-priya-away")
    if (!away) throw new Error("missing timesheet")
    away.payWeek = "2026-11-05 to 2026-11-11"
    await thursdayStore.timesheets.save(away)
    await runReminders(thursdayCtx)
    const summary = (await thursdayStore.notifications.all()).find((note) => note.to === "site.parramatta@example.com")
    expect(summary?.subject).toBe("Hours for 2026-11-05 to 2026-11-11")
    expect(summary?.body).toContain("supervisor not available (Nina Brooks)")
    expect(summary?.body).toContain("Please confirm these hours.")
  })
})

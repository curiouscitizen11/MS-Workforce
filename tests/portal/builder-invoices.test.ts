import { describe, expect, it } from "vitest"
import {
  builderInvoiceViewLooksSafe,
  invoiceForBuilder,
  invoicesForBuilder,
} from "@/lib/portal/builder-invoices"
import { markInvoiceIssued, markInvoicePaid, resolveInvoiceQuery, submitInvoiceQuery, unlockIssuedInvoice } from "@/lib/portal/invoice-lifecycle"
import { createMemoryStore } from "@/lib/portal/store"
import { taxInvoiceDetailsLabel } from "@/lib/portal/company"

const today = "2026-12-20"
const now = new Date("2026-12-20T01:00:00.000Z")

describe("builder invoice isolation", () => {
  it("lists only the signed-in builder's invoices and hides pay rates and private details", async () => {
    const store = createMemoryStore({ seed: true, now })
    const example = await invoicesForBuilder(store, "builder-example", today)
    const harbour = await invoicesForBuilder(store, "builder-harbour", today)
    expect(example.map((row) => row.id)).toEqual(["inv-example-ot"])
    expect(harbour.map((row) => row.id)).toEqual(["inv-harbour-week"])
    expect(example[0]?.lines.some((line) => line.label === "Overtime 175%" || line.label === "Overtime 225%")).toBe(true)
    expect(example[0]?.lines.some((line) => line.label === "Meal allowance")).toBe(true)
    expect(example[0]?.lines.every((line) => line.worker !== "Priya Shah")).toBe(true)
    expect(example[0]?.lines.some((line) => line.worker === "Priya S.")).toBe(true)
    for (const row of [...example, ...harbour]) {
      expect(builderInvoiceViewLooksSafe(row)).toBe(true)
      const blob = JSON.stringify(row)
      expect(blob).not.toContain("Priya Shah")
      expect(blob).not.toContain("Jordan Blake")
      expect(blob).not.toContain("$42")
      expect(blob).not.toContain("0400")
      expect(blob).not.toMatch(/payRate|rateSnapshot|tfn|bankAccount|superFund/)
    }
    expect(JSON.stringify(harbour)).not.toContain("Example Build")
    expect(JSON.stringify(example)).not.toContain("Harbour Homes")
    expect(JSON.stringify(example)).not.toContain("inv-harbour-week")
  })

  it("returns null for a guessed invoice id that belongs to another builder", async () => {
    const store = createMemoryStore({ seed: true, now })
    expect(await invoiceForBuilder(store, "builder-example", "inv-harbour-week", today)).toBeNull()
    expect(await invoiceForBuilder(store, "builder-harbour", "inv-example-ot", today)).toBeNull()
    expect(await invoiceForBuilder(store, "builder-example", "inv-example-ot", today)).toBeTruthy()
  })

  it("lets a builder query hours on their own draft and refuses another builder's invoice", async () => {
    const store = createMemoryStore({ seed: true, now })
    const own = await submitInvoiceQuery(
      store,
      "ba-alex-example",
      "builder-example",
      { invoiceId: "inv-example-ot", note: "Please check Friday overtime hours", lineId: "ts-priya-ot:overtime-first" },
      now,
    )
    expect(own.ok).toBe(true)
    const stolen = await submitInvoiceQuery(
      store,
      "ba-alex-example",
      "builder-example",
      { invoiceId: "inv-harbour-week", note: "Trying another builder", timesheetId: "ts-jordan-week" },
      now,
    )
    expect(stolen.ok).toBe(false)
    const queries = await store.invoiceQueries.forBuilder("builder-example")
    expect(queries).toHaveLength(1)
    expect(queries[0]?.note).toContain("Friday overtime")
    const harbourQueries = await store.invoiceQueries.forBuilder("builder-harbour")
    expect(harbourQueries).toHaveLength(0)
  })
})

describe("admin issue, pay, unlock and query resolve", () => {
  it("marks issued with a 14-day due date, locks the invoice, and can mark paid", async () => {
    const store = createMemoryStore({ seed: true, now })
    const issued = await markInvoiceIssued(
      store,
      "w-mav",
      "inv-example-ot",
      { xeroInvoiceNumber: "INV-2001", issueDate: "2026-12-21" },
      now,
    )
    expect(issued.ok).toBe(true)
    if (!issued.ok) return
    expect(issued.draft.status).toBe("issued")
    expect(issued.draft.dueDate).toBe("2027-01-04")
    expect(issued.draft.locked).toBe(true)
    const again = await markInvoiceIssued(
      store,
      "w-mav",
      "inv-example-ot",
      { xeroInvoiceNumber: "INV-2002", issueDate: "2026-12-22" },
      now,
    )
    expect(again.ok).toBe(false)
    const unlocked = await unlockIssuedInvoice(store, "w-mav", "inv-example-ot", "Wrong Xero number", now)
    expect(unlocked.ok).toBe(true)
    const audits = await store.audits.all()
    expect(audits.some((row) => row.action === "invoice-unlocked" && row.detail?.includes("Wrong Xero"))).toBe(true)
    const relocked = await markInvoiceIssued(
      store,
      "w-mav",
      "inv-example-ot",
      { xeroInvoiceNumber: "INV-2002", issueDate: "2026-12-21", dueDate: "2027-01-06" },
      now,
    )
    expect(relocked.ok).toBe(true)
    const paid = await markInvoicePaid(store, "w-mav", "inv-example-ot", "2026-12-30", now)
    expect(paid.ok).toBe(true)
    if (!paid.ok) return
    expect(paid.draft.status).toBe("paid")
  })

  it("closes the query window after issue and lets admin resolve a query", async () => {
    const store = createMemoryStore({ seed: true, now })
    const queried = await submitInvoiceQuery(
      store,
      "ba-alex-example",
      "builder-example",
      { invoiceId: "inv-example-ot", note: "Meal allowance looks high", timesheetId: "ts-priya-ot" },
      now,
    )
    expect(queried.ok).toBe(true)
    if (!queried.ok) return
    const issued = await markInvoiceIssued(
      store,
      "w-mav",
      "inv-example-ot",
      { xeroInvoiceNumber: "INV-2003", issueDate: "2026-12-21" },
      now,
    )
    expect(issued.ok).toBe(true)
    const late = await submitInvoiceQuery(
      store,
      "ba-alex-example",
      "builder-example",
      { invoiceId: "inv-example-ot", note: "Too late", timesheetId: "ts-priya-ot" },
      now,
    )
    expect(late.ok).toBe(false)
    const resolved = await resolveInvoiceQuery(store, "w-mav", queried.query.id, now)
    expect(resolved.ok).toBe(true)
    if (!resolved.ok) return
    expect(resolved.query.status).toBe("resolved")
  })

  it("keeps tax invoice details pending while the company is unregistered", () => {
    expect(taxInvoiceDetailsLabel()).toBe("Tax invoice details pending registration")
  })
})

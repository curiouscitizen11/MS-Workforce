import { describe, expect, it } from "vitest"
import { formatAuDate, formatAuNumericDate, formatSydneyDateTime } from "@/lib/portal/dates"
import { DEMO_SIGNATURE } from "@/lib/portal/seed"

describe("Sydney and Australian display dates", () => {
  it("formats UTC instants in Australia/Sydney with AEDT or AEST", () => {
    expect(formatSydneyDateTime("2026-12-29T20:53:17.807Z")).toBe("30 Dec 2026, 7:53 am AEDT")
    expect(formatSydneyDateTime("2026-07-15T20:53:17.807Z")).toBe("16 Jul 2026, 6:53 am AEST")
    expect(formatSydneyDateTime("not-a-date")).toBe("not-a-date")
  })

  it("shows calendar dates as day month year so 1 Jan cannot be read as 1 January swapped", () => {
    expect(formatAuDate("2026-01-01")).toBe("1 Jan 2026")
    expect(formatAuDate("2026-12-05")).toBe("5 Dec 2026")
  })

  it("shows builder dates as day/month/year", () => {
    expect(formatAuNumericDate("2026-01-01")).toBe("01/01/2026")
    expect(formatAuNumericDate("2026-12-05")).toBe("05/12/2026")
  })

  it("draws the demo supervisor signature in white for the dark signature box", () => {
    expect(DEMO_SIGNATURE).toContain(encodeURIComponent('stroke="#ffffff"'))
    expect(DEMO_SIGNATURE).not.toContain(encodeURIComponent('stroke="#0A2540"'))
  })
})

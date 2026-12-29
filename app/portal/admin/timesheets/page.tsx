import type { Metadata } from "next"
import Link from "next/link"
import { UnsignedHours } from "@/components/portal/UnsignedHours"
import { DemoBanner, Heading, StatusChip } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { formatDate, sydneyToday } from "@/lib/portal/dates"
import { formatHours } from "@/lib/portal/hours"
import { workDoneText } from "@/lib/portal/work-done"
import { payRunWeek } from "@/lib/portal/pay"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"
import { unsignedShifts, type UnsignedShift } from "@/lib/portal/unsigned"

export const metadata: Metadata = { title: "Pay run" }

export default async function AdminTimesheetsPage({ searchParams }: { searchParams: { view?: string | string[] } }) {
  await requireAdmin()
  const query = await Promise.resolve(searchParams)
  const view = query.view === "unsigned" || (Array.isArray(query.view) && query.view.includes("unsigned")) ? "unsigned" : "pay"
  const week = payRunWeek(new Date())
  const today = sydneyToday()
  const store = await getStore()
  const [allSheets, workers, offers] = await Promise.all([store.timesheets.all(), store.workers.all(), store.offers.all()])
  const sheets = allSheets.filter((sheet) => sheet.payWeek === week.label)
  const approved = sheets.filter((sheet) => sheet.status === "Approved")
  const totals = new Map<string, number>()
  for (const sheet of approved) totals.set(sheet.workerName, (totals.get(sheet.workerName) || 0) + sheet.totalHours)
  const names = new Map(workers.map((worker) => [worker.id, worker.name]))
  const shifts: UnsignedShift[] = offers.map((offer) => ({
    source: "shift-offer",
    id: offer.id,
    workerId: offer.workerId,
    workerName: names.get(offer.workerId) || "Worker",
    date: offer.shiftDate,
    builderOrSite: (offer.siteName || offer.suburb || "Site").trim(),
    accepted: offer.status === "Accepted",
  }))
  const unsigned = unsignedShifts({ shifts, timesheets: allSheets, today })
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <nav className="grid grid-cols-2 gap-2" aria-label="Hours">
        <Link href="/portal/admin/timesheets" className={view === "pay" ? "pill pill-teal w-full" : "pill pill-line-dark w-full"} aria-current={view === "pay" ? "page" : undefined}>
          Pay run
        </Link>
        <Link
          href="/portal/admin/timesheets?view=unsigned"
          className={view === "unsigned" ? "pill pill-teal w-full" : "pill pill-line-dark w-full"}
          aria-current={view === "unsigned" ? "page" : undefined}
        >
          Not signed yet
        </Link>
      </nav>
      {view === "unsigned" ? (
        <>
          <Heading
            kicker="Hours"
            title="Not signed yet"
            text="Accepted shifts with no signed timesheet, oldest first. Amber after 2 days, red after 7."
          />
          <UnsignedHours rows={unsigned} />
        </>
      ) : (
        <>
          <Heading kicker="Pay run" title={formatDate(week.start) + " to " + formatDate(week.end)} text="Approved hours only. Pay day Thursday. Overtime stays in Xero." />
          <ul className="space-y-2">
            {Array.from(totals.entries()).map(([name, hours]) => (
              <li key={name} className="flex items-center justify-between rounded-2xl bg-white px-3 py-3 text-sm font-semibold">
                <span>{name}</span>
                <span>{formatHours(hours)} hours</span>
              </li>
            ))}
          </ul>
          <ul className="space-y-2">
            {sheets.map((sheet) => {
              const waiting = sheet.status === "Awaiting sign-off" || sheet.status === "Confirmed by phone"
              const flags = [
                sheet.totalHours > 12 ? "Over 12 hours" : "",
                sheet.totalHours < 4 ? "Under 4 hours" : "",
                sheet.signerMismatch ? "Different signer" : "",
                sheet.incident ? "Incident" : "",
                sheet.corrected ? "Corrected by MS Workforce" : "",
                sheet.source === "admin-manual" ? "Admin manual" : "",
                sheet.signaturePng || waiting ? "" : "No supervisor signature",
              ].filter(Boolean)
              return (
                <li key={sheet.id}>
                  <Link href={"/portal/timesheet/" + sheet.id} className="block rounded-2xl bg-white px-3 py-3">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{sheet.workerName}</span>
                      <StatusChip level={sheet.status === "Approved" ? "ok" : "pending"}>{sheet.status}</StatusChip>
                    </span>
                    <span className="mt-1 block text-xs text-navy/70">
                      {formatDate(sheet.workDate)} · {formatHours(sheet.totalHours)} hours
                      {flags.length ? " · " + flags.join(" · ") : ""}
                    </span>
                    <span className="mt-1 block text-sm">{workDoneText(sheet.tasks, sheet.taskNote)}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
          <a className="pill pill-teal w-full" href="/api/portal/admin/xero">
            Export for Xero
          </a>
          <Link href="/portal/admin/timesheets/missed" className="pill pill-line-dark w-full">
            Record a missed timesheet
          </Link>
          <Link href="/portal/admin/invoices" className="pill pill-line-dark w-full">
            Draft invoices
          </Link>
        </>
      )}
    </div>
  )
}

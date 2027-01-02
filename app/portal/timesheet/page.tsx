import type { Metadata } from "next"
import { MyShiftsList } from "@/components/portal/MyShiftsList"
import { TimesheetForm } from "@/components/portal/TimesheetForm"
import { WaitingForApproval } from "@/components/portal/Waiting"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { formatDate, sydneyToday } from "@/lib/portal/dates"
import { datesInWeek, weekContaining } from "@/lib/portal/pay"
import { requireUser } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"
import { workerShiftRows } from "@/lib/portal/worker-shifts"
import Link from "next/link"

export const metadata: Metadata = { title: "Log today's hours" }

export default async function TimesheetPage() {
  const { worker } = await requireUser()
  if (worker.role !== "admin" && (worker.status === "Applicant" || worker.status === "Onboarding")) {
    return (
      <div className="space-y-4">
        <Heading kicker="Hours" title="Log today's hours" />
        <WaitingForApproval done={Boolean(worker.onboardingSubmitted)} inductionPassed={Boolean(worker.inductionPassed)} />
      </div>
    )
  }
  const store = await getStore()
  const today = sydneyToday()
  const offers = (await store.offers.all()).filter((offer) => offer.workerId === worker.id && offer.status === "Accepted")
  const sheets = (await store.timesheets.all()).filter((sheet) => sheet.workerId === worker.id)
  const placements = await store.placements.all()
  const builders = await store.builders.all()
  const breakRuleFor = (placementRef: string) => {
    const placement = placements.find((row) => row.placementRef === placementRef)
    const builder = placement ? builders.find((row) => row.id === placement.builderId) : null
    return builder?.breakRule === "auto30at8" ? ("auto30at8" as const) : ("none" as const)
  }
  const week = weekContaining(today)
  const days = datesInWeek(week)
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading kicker="Hours" title="Log today's hours" text="Enter your times at the end of the day." />
      <TimesheetForm
        today={today}
        workerName={worker.name}
        shifts={offers.map((offer) => ({
          id: offer.id,
          workDate: offer.shiftDate,
          siteName: offer.siteName || offer.suburb,
          suburb: offer.suburb,
          builder: offer.siteContact || "Site",
          start: offer.startTime,
          finish: offer.usualFinish || "15:30",
          signer: offer.timesheetSigner || offer.siteContact || "",
          signerRole: offer.signerRole || "Site supervisor",
          breakRule: breakRuleFor(offer.placementRef),
        }))}
        savedSheets={sheets.map((sheet) => ({
          offerId: sheet.offerId,
          workDate: sheet.workDate,
          start: sheet.start,
          finish: sheet.finish,
          breakMinutes: sheet.breakMinutes,
          breakStart: sheet.breakStart,
          workThrough: sheet.workThrough,
          tasks: sheet.tasks,
          taskNote: sheet.taskNote,
          incident: sheet.incident,
          incidentNote: sheet.incidentNote,
          supervisorName: sheet.supervisorName,
          supervisorEmail: sheet.supervisorEmail,
          supervisorRole: sheet.supervisorRole,
          signaturePng: sheet.signaturePng,
          status: sheet.status,
        }))}
      />
      {worker.role === "worker" ? (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">My Shifts</h2>
            <Link href="/portal/my-shifts" className="inline-flex min-h-12 items-center text-sm font-semibold text-teal-600">
              See all
            </Link>
          </div>
          <MyShiftsList rows={workerShiftRows(sheets, worker.id).slice(0, 5)} />
        </section>
      ) : null}
      <section className="rounded-2xl border border-navy/10 bg-white p-3">
        <h2 className="text-sm font-semibold">This week</h2>
        <ul className="mt-2 space-y-1">
          {days.map((day) => {
            const sheet = sheets.find((item) => item.workDate === day && item.status !== "Draft")
            const shift = offers.some((offer) => offer.shiftDate === day)
            const label = sheet ? sheet.status : shift ? "Not signed" : "No shift"
            return (
              <li key={day} className="flex items-center justify-between gap-2 text-sm">
                <span>{formatDate(day)}</span>
                {sheet ? (
                  <Link href={"/portal/timesheet/" + sheet.id} className="font-semibold text-teal-600">
                    {label}
                  </Link>
                ) : (
                  <span className="text-navy/70">{label}</span>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

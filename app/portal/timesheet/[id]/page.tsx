import type { Metadata } from "next"
import { TimesheetAdmin } from "@/components/portal/TimesheetAdmin"
import { TimesheetHistory } from "@/components/portal/TimesheetHistory"
import { WaitingForApproval } from "@/components/portal/Waiting"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { formatDate, formatLongDate, formatSydneyDateTime } from "@/lib/portal/dates"
import { formatBreak, formatHours } from "@/lib/portal/hours"
import { workerCanEditTimesheet } from "@/lib/portal/timesheet-lock"
import { workDoneText } from "@/lib/portal/work-done"
import { cutoffMessage } from "@/lib/portal/pay"
import { ContactLine } from "@/components/portal/ContactLine"
import { requireUser } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"
import Link from "next/link"
import { notFound } from "next/navigation"

export const metadata: Metadata = { title: "Signed hours" }

export default async function SignedTimesheetPage({ params }: { params: { id: string } }) {
  const { id } = await Promise.resolve(params)
  const { worker } = await requireUser()
  if (worker.role !== "admin" && (worker.status === "Applicant" || worker.status === "Onboarding")) {
    return (
      <div className="space-y-4">
        <WaitingForApproval done={Boolean(worker.onboardingSubmitted)} inductionPassed={Boolean(worker.inductionPassed)} />
      </div>
    )
  }
  const store = await getStore()
  const sheet = await store.timesheets.get(id)
  if (!sheet || (worker.role !== "admin" && sheet.workerId !== worker.id)) notFound()
  const mine = (await store.timesheets.all()).filter(
    (item) => item.workerId === sheet.workerId && item.status === "Approved" && item.payWeek === sheet.payWeek,
  )
  const total = Math.round(mine.reduce((sum, item) => sum + item.totalHours, 0) * 100) / 100
  const late = cutoffMessage({
    start: "",
    end: "",
    payDay: sheet.payDay || "",
    label: sheet.payWeek || "",
    afterCutoff: Boolean(sheet.afterCutoff),
  })
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Timesheet"
        title={
          sheet.status === "Approved"
            ? "Approved for pay. " + formatHours(sheet.totalHours) + " hours on " + formatDate(sheet.workDate) + "."
            : sheet.status === "Awaiting sign-off"
              ? "Awaiting sign-off. " + formatHours(sheet.totalHours) + " hours on " + formatDate(sheet.workDate) + "."
              : sheet.status === "Confirmed by phone"
                ? "Confirmed by phone. " + formatHours(sheet.totalHours) + " hours on " + formatDate(sheet.workDate) + "."
                : sheet.signaturePng
                  ? "Waiting for MS Workforce to approve. " + formatHours(sheet.totalHours) + " hours on " + formatDate(sheet.workDate) + "."
                  : "Needs a supervisor signature. " + formatHours(sheet.totalHours) + " hours on " + formatDate(sheet.workDate) + "."
        }
        text={sheet.workerName + " · MS Workforce"}
      />
      <p className="text-sm font-semibold" data-testid="week-total">
        This week: {formatHours(total)} hours so far · Pay day: {sheet.payDay ? formatLongDate(sheet.payDay) : "Thursday"}
      </p>
      {late ? <p className="rounded-2xl bg-[#FEF3C7] px-3 py-3 text-sm font-semibold text-[#B45309]">{late}</p> : null}
      <dl className="grid grid-cols-3 gap-2 rounded-2xl border border-navy/10 bg-white p-3 text-sm">
        <div>
          <dt className="text-navy/70">Start</dt>
          <dd className="font-semibold">{sheet.start}</dd>
        </div>
        <div>
          <dt className="text-navy/70">Finish</dt>
          <dd className="font-semibold">{sheet.finish}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-navy/70">Break</dt>
          <dd className="break-words font-semibold">{formatBreak(sheet.breakMinutes, sheet.breakStart, sheet.workThrough)}</dd>
        </div>
      </dl>
      <p className="text-sm">
        <span className="text-navy/70">What did you do today? </span>
        <span className="font-semibold">{workDoneText(sheet.tasks, sheet.taskNote) || "Not recorded"}</span>
      </p>
      <p className="text-sm">
        {sheet.siteName || sheet.suburb} · {sheet.status}
        {sheet.signerMismatch ? " · Different signer" : ""}
        {sheet.incident ? " · Incident reported" : ""}
        {sheet.corrected ? " · Corrected by MS Workforce" : ""}
        {sheet.source === "admin-manual" ? " · Admin manual" : ""}
      </p>
      {sheet.signaturePng ? (
        <section className="rounded-2xl border border-navy/10 bg-white p-3">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-navy/70">Supervisor signature</p>
          <p className="mt-1 font-semibold">{sheet.supervisorName}</p>
          {sheet.supervisorEmail ? <p className="text-sm text-navy/70">{sheet.supervisorEmail}</p> : null}
          <p className="text-sm text-navy/70">{sheet.supervisorRole}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={sheet.signaturePng} alt={"Signature of " + (sheet.supervisorName || "the supervisor")} className="mt-2 h-16 w-full rounded-md bg-[#0b1a2e] object-contain" />
        </section>
      ) : null}
      {sheet.status === "Awaiting sign-off" ? (
        <p className="text-sm font-semibold">Supervisor not available{sheet.supervisorName ? ": " + sheet.supervisorName : ""}. The site contact is asked to confirm these hours on Thursday.</p>
      ) : null}
      {sheet.status === "Confirmed by phone" && sheet.phoneConfirmNote ? (
        <p className="text-sm font-semibold">Phone note: {sheet.phoneConfirmNote}</p>
      ) : null}
      {sheet.source === "admin-manual" ? (
        <section className="rounded-2xl border border-navy/10 bg-white p-3 text-sm" data-testid="admin-manual-audit">
          <p className="font-semibold">Admin manual timesheet</p>
          <p className="mt-1">Reason: {sheet.adminManualReason}</p>
          <p className="mt-1 text-navy/80">
            Entered by {sheet.adminManualByName || "admin"}
            {sheet.adminManualAt ? " · " + formatSydneyDateTime(sheet.adminManualAt) : ""}
          </p>
        </section>
      ) : null}
      {!sheet.signaturePng && sheet.status !== "Awaiting sign-off" && sheet.status !== "Confirmed by phone" ? (
        <p className="text-sm font-semibold">No supervisor signature</p>
      ) : null}
      {worker.role !== "admin" && workerCanEditTimesheet(sheet.status) ? (
        <Link href="/portal/timesheet" className="pill pill-line-dark w-full">
          Change these hours
        </Link>
      ) : null}
      {worker.role !== "admin" && !workerCanEditTimesheet(sheet.status) ? (
        <p className="text-sm font-semibold">Approved for pay. These hours are locked.</p>
      ) : null}
      {worker.role === "admin" ? <TimesheetHistory sheet={sheet} /> : null}
      <ContactLine lead="Something wrong?" />
      <Link href="/portal" className="pill pill-teal w-full">
        Back to home
      </Link>
      {worker.role === "admin" ? (
        <TimesheetAdmin
          sheetId={sheet.id}
          start={sheet.start}
          finish={sheet.finish}
          breakMinutes={sheet.breakMinutes}
          breakStart={sheet.breakStart}
          workThrough={sheet.workThrough}
          cribTaken={sheet.cribTaken}
          lafhaDays={sheet.lafhaDays}
          vehicleKm={sheet.vehicleKm}
          status={sheet.status}
          signed={
            Boolean(sheet.signaturePng && sheet.supervisorName && sheet.supervisorEmail) ||
            sheet.status === "Confirmed by phone" ||
            sheet.source === "admin-manual"
          }
          siteContactStatus={sheet.siteContactStatus}
          siteContactNote={sheet.siteContactNote}
        />
      ) : null}
    </div>
  )
}

"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { createWeekPayrollExport, voidAdminPayrollExport } from "@/app/portal/actions"
import { PayWeekPicker } from "@/components/portal/PayWeekPicker"
import { fieldClass } from "@/components/portal/ui"
import { formatAuDate, formatSydneyDateTime } from "@/lib/portal/dates"
import { formatHours } from "@/lib/portal/hours"
import { formatMoney } from "@/lib/portal/invoices"
import { payHoursLabel, PENALTY_NOTE, SUPER_CHECK_NOTE, workerTotalsFromLines } from "@/lib/portal/payroll"
import type { PayrollExport, PayrollLine } from "@/lib/portal/types"

export function PayrollAdmin({
  payWeek,
  previewLines,
  previewError,
  active,
  lateApproved,
  voided,
}: {
  payWeek: string
  previewLines: PayrollLine[]
  previewError: string
  active: PayrollExport | null
  lateApproved: Array<{ id: string; workerName: string; workDate: string; hours: number }>
  voided: PayrollExport[]
}) {
  const router = useRouter()
  const [error, setError] = useState("")
  const [voidReason, setVoidReason] = useState("")
  const [pending, start] = useTransition()
  const lines = active?.lines || previewLines
  const totals = active?.workerTotals || workerTotalsFromLines(previewLines)

  return (
    <div className="space-y-4">
      {lateApproved.length ? (
        <section role="alert" className="space-y-2 rounded-2xl border border-[#F59E0B] bg-[#3b2a12] p-3" data-testid="late-approved-warning">
          <p className="text-sm font-semibold text-[#FDE68A]">
            Some approved timesheets for this pay week are not in the current payroll export.
          </p>
          <p className="text-sm text-[#FDE68A]">
            Void this export and generate it again so nobody is missed.
          </p>
          <ul className="space-y-1 text-sm text-[#FDE68A]">
            {lateApproved.map((sheet) => (
              <li key={sheet.id}>
                {sheet.workerName} · {formatAuDate(sheet.workDate)} · {formatHours(sheet.hours)} hrs
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3">
        <PayWeekPicker payWeek={payWeek} basePath="/portal/admin/payroll" />
        <p className="text-sm text-navy/80">
          Approved timesheets only, using the locked pay rate. Charge rates and margins stay off this screen.
        </p>
        <p className="text-sm text-navy/80">{SUPER_CHECK_NOTE}</p>
        <p className="text-sm text-navy/80">{PENALTY_NOTE}</p>
        {previewError ? (
          <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
            {previewError}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
            {error}
          </p>
        ) : null}
        <a className="pill pill-line-dark w-full" href={"/api/portal/admin/archive?week=" + encodeURIComponent(payWeek)}>
          Download this week&apos;s 7-year archive
        </a>
        {!active ? (
          <button
            type="button"
            className="pill pill-teal w-full"
            disabled={pending || previewLines.length === 0}
            onClick={() => {
              setError("")
              start(async () => {
                const result = await createWeekPayrollExport(payWeek)
                if (!result.ok) setError(result.error)
                else router.refresh()
              })
            }}
          >
            {pending ? "Generating…" : "Generate payroll export"}
          </button>
        ) : (
          <a className="pill pill-teal w-full" href={"/api/portal/admin/payroll/csv?week=" + encodeURIComponent(payWeek)}>
            Download payroll summary CSV
          </a>
        )}
      </section>
      {active ? (
        <p className="text-sm">
          Active export {active.id} · {formatSydneyDateTime(active.createdAt)}
        </p>
      ) : null}
      <ul className="space-y-2">
        {lines.map((line) => (
          <li key={line.timesheetId} className="rounded-2xl border border-navy/10 bg-white p-3 text-sm">
            <p className="font-semibold">
              {line.workerName} · {formatAuDate(line.workDate)} · {line.day}
            </p>
            <p className="text-navy/80">
              {line.start}–{line.finish} · {formatHours(line.hoursWorked)} hrs worked
              {line.hoursPaid !== line.hoursWorked
                ? " → " + formatHours(line.hoursPaid) + " hrs paid" + (line.minimum4hApplied ? " (4-hr minimum)" : " (30-min increment)")
                : " · " + formatHours(line.hoursPaid) + " hrs paid"}
            </p>
            {payHoursLabel(line.hoursWorked, line.hoursPaid) ? (
              <p className="mt-1 font-semibold">{payHoursLabel(line.hoursWorked, line.hoursPaid)}</p>
            ) : null}
            <p>
              Pay rate {formatMoney(line.payRateSnapshot)} · wages {formatMoney(line.grossPayCheck)} · fares{" "}
              {line.faresDay ? "1 day " + formatMoney(line.faresAmount) : formatMoney(0)} · super check {formatMoney(line.superCheck)}
            </p>
            {line.ordinaryHours != null ? (
              <p className="text-navy/80">
                Ordinary {formatHours(line.ordinaryHours)} · OT first {formatHours(line.overtimeFirstHours || 0)} · OT after{" "}
                {formatHours(line.overtimeAfterHours || 0)} · penalty {formatHours(line.penaltyHours || 0)}
              </p>
            ) : null}
            {line.mealAllowance ? <p>Meal allowance {formatMoney(line.mealAllowance)}</p> : null}
            {line.lafhaAmount ? <p>Living away {formatMoney(line.lafhaAmount)}</p> : null}
            {line.vehicleAmount ? <p>Own vehicle {formatMoney(line.vehicleAmount)}</p> : null}
            {line.flag ? <p className="mt-1 text-xs text-navy/70">{line.flag}</p> : null}
            {line.penaltyNote ? <p className="mt-1 text-xs font-semibold">{line.penaltyNote}</p> : null}
          </li>
        ))}
      </ul>
      {totals.length ? (
        <section className="space-y-2">
          <p className="text-sm font-semibold">Worker totals</p>
          {totals.map((total) => (
            <p key={total.workerId} className="rounded-2xl bg-white px-3 py-3 text-sm">
              {total.workerName}: {total.daysAttended} day{total.daysAttended === 1 ? "" : "s"}, {formatHours(total.hoursWorked)} hrs
              worked, {formatHours(total.hoursPaid)} hrs paid, wages {formatMoney(total.grossPayCheck)}, fares {formatMoney(total.faresAmount)},
              super check {formatMoney(total.superCheck)}
            </p>
          ))}
        </section>
      ) : null}
      {active ? (
        <form
          className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3"
          onSubmit={(event) => {
            event.preventDefault()
            start(async () => {
              const result = await voidAdminPayrollExport(active.id, voidReason)
              if (!result.ok) setError(result.error)
              else {
                setVoidReason("")
                router.refresh()
              }
            })
          }}
        >
          <p className="text-sm font-semibold">Void this payroll export and unlock its timesheets</p>
          <label className="block text-sm font-semibold" htmlFor="payroll-void-reason">
            Reason
            <input
              id="payroll-void-reason"
              aria-label="Payroll void reason"
              className={fieldClass}
              value={voidReason}
              maxLength={300}
              onChange={(event) => setVoidReason(event.target.value)}
            />
          </label>
          <button className="pill pill-line-dark w-full" disabled={pending}>
            Void payroll export
          </button>
        </form>
      ) : null}
      {voided.length ? (
        <section className="space-y-2">
          <p className="text-sm font-semibold">Voided payroll exports</p>
          {voided.map((row) => (
            <p key={row.id} className="rounded-2xl bg-white px-3 py-3 text-sm">
              {row.id} · voided {row.voidedAt ? formatSydneyDateTime(row.voidedAt) : ""}
              {row.voidReason ? " · " + row.voidReason : ""}
            </p>
          ))}
        </section>
      ) : null}
    </div>
  )
}

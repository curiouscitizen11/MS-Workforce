import { PayWeekPicker } from "@/components/portal/PayWeekPicker"
import { formatAuDate } from "@/lib/portal/dates"
import { formatHours } from "@/lib/portal/hours"
import { formatMoney } from "@/lib/portal/invoices"
import { DIRECT_MARGIN_LABEL, GST_NOT_INCOME, type MarginGroup, type MarginLine, type MarginReport } from "@/lib/portal/margin-report"
import { SUPER_CHECK_NOTE } from "@/lib/portal/payroll"
import { payRunWeek } from "@/lib/portal/pay"

function TotalsBlock({ title, totals }: { title: string; totals: MarginReport["overall"] }) {
  return (
    <section className="space-y-1 rounded-2xl border border-navy/10 bg-white p-3 text-sm">
      <p className="font-semibold">{title}</p>
      <p>
        {formatHours(totals.hoursWorked)} hrs worked · {formatHours(totals.hoursPaid)} hrs paid · {formatHours(totals.hoursBilled)} hrs billed
      </p>
      <p>
        Wages {formatMoney(totals.wages)} · fares {formatMoney(totals.fares)} · super check {formatMoney(totals.superCheck)} · workers
        comp {formatMoney(totals.workersComp)}
      </p>
      <p>Total worker cost {formatMoney(totals.workerCost)}</p>
      <p>
        Charge {formatMoney(totals.chargeExGst)} ex GST · GST {formatMoney(totals.gst)} · {formatMoney(totals.chargeInclGst)} incl GST
      </p>
      <p className="font-semibold">
        {DIRECT_MARGIN_LABEL}: {formatMoney(totals.margin)} ({totals.marginPercent.toFixed(2)}%)
      </p>
    </section>
  )
}

function GroupList({ title, groups }: { title: string; groups: MarginGroup[] }) {
  if (!groups.length) return null
  return (
    <section className="space-y-2">
      <p className="text-sm font-semibold">{title}</p>
      {groups.map((group) => (
        <p key={group.id} className="rounded-2xl bg-white px-3 py-3 text-sm">
          <span className="font-semibold">{group.name}</span>
          {": "}
          {formatHours(group.totals.hoursWorked)} hrs worked · {formatHours(group.totals.hoursPaid)} hrs paid · worker cost{" "}
          {formatMoney(group.totals.workerCost)} · charge {formatMoney(group.totals.chargeExGst)} ex GST · {DIRECT_MARGIN_LABEL}{" "}
          {formatMoney(group.totals.margin)} ({group.totals.marginPercent.toFixed(2)}%)
        </p>
      ))}
    </section>
  )
}

function LineCard({ line }: { line: MarginLine }) {
  return (
    <li className="rounded-2xl border border-navy/10 bg-white p-3 text-sm">
      <p className="font-semibold">
        {line.workerName} · {line.builderName} · {formatAuDate(line.workDate)}
      </p>
      <p>
        {formatHours(line.hoursWorked)} hrs worked · {formatHours(line.hoursPaid)} hrs paid · {formatHours(line.hoursBilled)} hrs billed
      </p>
      {line.minimumNote ? <p className="font-semibold">{line.minimumNote}</p> : null}
      <p>
        Wages {formatMoney(line.wages)} · fares {formatMoney(line.fares)} · super {formatMoney(line.superCheck)} · workers comp{" "}
        {formatMoney(line.workersComp)} · cost {formatMoney(line.workerCost)}
      </p>
      <p>
        Charge {formatMoney(line.chargeExGst)} ex GST · margin {formatMoney(line.margin)} ({line.marginPercent.toFixed(2)}%)
        {line.provisional ? " provisional" : ""}
      </p>
      {line.overtimeHours ? <p>Overtime {formatHours(line.overtimeHours)} hrs</p> : null}
      {line.penaltyHours ? <p>Meal-break penalty {formatHours(line.penaltyHours)} hrs</p> : null}
      {line.mealAllowance ? <p>Meal allowance {formatMoney(line.mealAllowance)}</p> : null}
      {line.lafhaAmount ? <p>Living away {formatMoney(line.lafhaAmount)}</p> : null}
      {line.vehicleAmount ? <p>Own vehicle {formatMoney(line.vehicleAmount)}</p> : null}
      {line.flags.length ? <p className="mt-1 text-xs text-navy/70">{line.flags.join(" · ")}</p> : null}
      {line.penaltyNote ? <p className="mt-1 text-xs font-semibold">{line.penaltyNote}</p> : null}
    </li>
  )
}

export function ReportsAdmin({
  payWeek,
  month,
  from,
  to,
  report,
  error,
}: {
  payWeek: string
  month: string
  from: string
  to: string
  report: MarginReport | null
  error: string
}) {
  const week = payRunWeek(new Date())
  const archiveWeek = "/api/portal/admin/archive?week=" + encodeURIComponent(payWeek || week.label)
  const archiveMonth = "/api/portal/admin/archive?month=" + encodeURIComponent(month || week.start.slice(0, 7))
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3">
        <PayWeekPicker payWeek={payWeek} basePath="/portal/admin/reports" />
        <form className="space-y-2" method="get" action="/portal/admin/reports">
          <label className="block text-sm font-semibold" htmlFor="report-month">
            Month
            <input id="report-month" name="month" type="month" defaultValue={month} className="portal-field mt-2 w-full px-3" />
          </label>
          <label className="block text-sm font-semibold" htmlFor="report-from">
            From
            <input id="report-from" name="from" type="date" defaultValue={from} className="portal-field mt-2 w-full px-3" />
          </label>
          <label className="block text-sm font-semibold" htmlFor="report-to">
            To
            <input id="report-to" name="to" type="date" defaultValue={to} className="portal-field mt-2 w-full px-3" />
          </label>
          <button className="pill pill-line-dark w-full">Apply date filter</button>
        </form>
        <p className="text-sm text-navy/80">{SUPER_CHECK_NOTE}</p>
        <p className="text-sm text-navy/80">{GST_NOT_INCOME}</p>
        <p className="text-sm text-navy/80">{DIRECT_MARGIN_LABEL}.</p>
      </section>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
          {error}
        </p>
      ) : null}
      {report ? (
        <>
          <TotalsBlock title="Overall totals" totals={report.overall} />
          <GroupList title="Per worker" groups={report.byWorker} />
          <GroupList title="Per builder" groups={report.byBuilder} />
          <section className="space-y-2">
            <p className="text-sm font-semibold">Per line</p>
            <ul className="space-y-2">
              {report.lines.map((line) => (
                <LineCard key={line.timesheetId} line={line} />
              ))}
            </ul>
          </section>
        </>
      ) : null}
      <section className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3" data-testid="archive-card">
        <p className="text-sm font-semibold">7-year archive</p>
        <p className="text-sm text-navy/80">
          Download a ZIP of timesheets, history, locked rates, invoices (including voided), payroll exports and the audit log, as CSV
          and JSON, with SHA-256 checksums. Keep it for 7 years.
        </p>
        <a className="pill pill-teal w-full" href={archiveWeek}>
          Download pay-week archive
        </a>
        <a className="pill pill-line-dark w-full" href={archiveMonth}>
          Download month archive
        </a>
      </section>
    </div>
  )
}

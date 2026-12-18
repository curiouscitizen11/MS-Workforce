import Link from "next/link"
import { addDays } from "@/lib/portal/dates"
import { rosterHourWords, type RosterRow } from "@/lib/portal/roster"
import { StatusChip } from "@/components/portal/ui"

export function RosterBoard({
  label,
  monday,
  current,
  rows,
}: {
  label: string
  monday: string
  current: boolean
  rows: RosterRow[]
}) {
  const previous = "/portal/admin/roster?week=" + addDays(monday, -7)
  const next = "/portal/admin/roster?week=" + addDays(monday, 7)
  const headings = rows[0]?.days || []
  return (
    <section className="space-y-3" aria-label="Week roster">
      <div className="roster-nav">
        <Link href={previous} className="pill pill-line-dark" aria-label="Previous week">
          Previous
        </Link>
        <h2>{label}</h2>
        <Link href={next} className="pill pill-line-dark" aria-label="Next week">
          Next
        </Link>
      </div>
      {current ? null : (
        <Link href="/portal/admin/roster" className="pill pill-line-dark">
          This week
        </Link>
      )}
      {rows.length === 0 ? <p className="text-sm">No workers yet.</p> : null}
      {rows.length ? (
        <div className="roster-scroll">
          <table className="roster-table">
            <caption className="sr-only">Accepted shifts for {label}. One row per worker.</caption>
            <thead>
              <tr>
                <th className="roster-name" scope="col">
                  Worker
                </th>
                {headings.map((day) => (
                  <th key={day.date} className={"roster-day" + (day.today ? " roster-today" : "")} scope="col">
                    <span className="block">{day.dow}</span>
                    <span className="block">{day.day}</span>
                    {day.today ? <span className="block">Today</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.workerId}>
                  <th className="roster-name" scope="row">
                    <span className="roster-worker">{row.name}</span>
                    {row.visaType ? <span className="roster-meta">{row.visaType}</span> : null}
                    <span className="roster-meta">This week: {rosterHourWords(row.weekHours)}</span>
                    {row.limitLabel ? <span className="roster-meta">Limit {row.limitLabel}</span> : null}
                    {row.warning ? (
                      <span className="roster-warning">
                        <StatusChip level="warning">Over visa hours</StatusChip>
                        <span className="roster-meta">{row.warning}</span>
                      </span>
                    ) : null}
                  </th>
                  {row.days.map((day) => (
                    <td key={day.date} className={day.today ? "roster-today" : undefined}>
                      {day.shifts.length === 0 ? <span className="sr-only">No shift</span> : null}
                      {day.shifts.map((shift) => (
                        <Link key={shift.id} href={"/portal/shifts/" + shift.id} className="roster-shift">
                          <span>{shift.label}</span>
                          {shift.time ? <span className="roster-meta">{shift.time}</span> : null}
                        </Link>
                      ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  )
}

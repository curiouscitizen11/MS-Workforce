import Link from "next/link"
import { addDays } from "@/lib/portal/dates"
import { rosterHourWords, type RosterRow, type RosterShift } from "@/lib/portal/roster"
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
    <section className="roster-board space-y-3" aria-label="Week roster">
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
        <>
          <div className="roster-wide">
            <div className="roster-grid" role="table" aria-label={"Accepted shifts for " + label}>
              <div className="roster-line" role="row">
                <div className="roster-grid-name roster-head" role="columnheader">
                  Worker
                </div>
                {headings.map((day) => (
                  <div key={day.date} className={"roster-head" + (day.today ? " roster-today" : "")} role="columnheader">
                    <span className="roster-dow">{day.dow}</span>
                    <span className="roster-dom">{day.day}</span>
                    {day.today ? <span className="roster-dow">Today</span> : null}
                  </div>
                ))}
              </div>
              {rows.map((row) => (
                <WorkerGrid key={row.workerId} row={row} />
              ))}
            </div>
          </div>
          <div className="roster-stack">
            {rows.map((row) => (
              <WorkerDays key={row.workerId} row={row} />
            ))}
          </div>
        </>
      ) : null}
    </section>
  )
}

function WorkerFacts({ row }: { row: RosterRow }) {
  return (
    <>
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
    </>
  )
}

function ShiftLinks({ shifts }: { shifts: RosterShift[] }) {
  if (!shifts.length) return <span className="roster-meta">No shift</span>
  return (
    <>
      {shifts.map((shift) => (
        <Link key={shift.id} href={"/portal/shifts/" + shift.id} className="roster-shift">
          <span>{shift.label}</span>
          {shift.time ? <span className="roster-meta">{shift.time}</span> : null}
        </Link>
      ))}
    </>
  )
}

function WorkerGrid({ row }: { row: RosterRow }) {
  return (
    <div className="roster-line" role="row">
      <div className="roster-grid-name" role="rowheader">
        <WorkerFacts row={row} />
      </div>
      {row.days.map((day) => (
        <div key={day.date} className={"roster-cell" + (day.today ? " roster-today" : "")} role="cell">
          <ShiftLinks shifts={day.shifts} />
        </div>
      ))}
    </div>
  )
}

function WorkerDays({ row }: { row: RosterRow }) {
  return (
    <article className="roster-card">
      <h3>
        <WorkerFacts row={row} />
      </h3>
      <ol className="roster-daylist">
        {row.days.map((day) => (
          <li key={day.date} className={day.today ? "roster-today" : undefined}>
            <span className="roster-daylabel">
              {weekdayLong(day.date)} {day.day}
              {day.today ? <span className="roster-today-word">Today</span> : null}
            </span>
            <ShiftLinks shifts={day.shifts} />
          </li>
        ))}
      </ol>
    </article>
  )
}

function weekdayLong(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number)
  return new Intl.DateTimeFormat("en-AU", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)))
}

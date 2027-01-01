"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { saveMissedTimesheet } from "@/app/portal/actions"
import { fieldClass } from "@/components/portal/ui"
import { formatAuDate } from "@/lib/portal/dates"
import type { Placement } from "@/lib/portal/types"

export function MissedTimesheetForm({
  workers,
  placements,
}: {
  workers: Array<{ id: string; name: string }>
  placements: Placement[]
}) {
  const router = useRouter()
  const [workerId, setWorkerId] = useState(workers[0]?.id || "")
  const [placementRef, setPlacementRef] = useState(placements[0]?.placementRef || "")
  const [workDate, setWorkDate] = useState("")
  const [start, setStart] = useState("07:00")
  const [finish, setFinish] = useState("15:30")
  const [breakMinutes, setBreakMinutes] = useState(30)
  const [breakStart, setBreakStart] = useState("12:00")
  const [workThrough, setWorkThrough] = useState("")
  const [reason, setReason] = useState("")
  const [error, setError] = useState("")
  const [pending, startTransition] = useTransition()

  return (
    <form
      className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3"
      data-testid="missed-timesheet-form"
      onSubmit={(event) => {
        event.preventDefault()
        startTransition(async () => {
          const result = await saveMissedTimesheet({
            workerId,
            placementRef,
            workDate,
            start,
            finish,
            breakMinutes,
            breakStart: breakMinutes === 0 ? undefined : breakStart,
            workThrough: breakMinutes === 0 ? workThrough : undefined,
            reason,
          })
          if (!result.ok) {
            setError(result.error)
            return
          }
          router.push("/portal/timesheet/" + result.id)
          router.refresh()
        })
      }}
    >
      <p className="text-sm font-semibold">Record a missed timesheet</p>
      <p className="text-sm text-navy/80">
        Use this when a worker could not log hours, including after the 7-day window. A reason is required. Approval still locks the rate card. Never $0.
      </p>
      <label className="block text-sm font-semibold" htmlFor="missed-worker">
        Worker
        <select id="missed-worker" aria-label="Worker" className={fieldClass} value={workerId} onChange={(event) => setWorkerId(event.target.value)}>
          {workers.map((worker) => (
            <option key={worker.id} value={worker.id}>
              {worker.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-semibold" htmlFor="missed-placement">
        Placement
        <select
          id="missed-placement"
          aria-label="Placement"
          className={fieldClass}
          value={placementRef}
          onChange={(event) => setPlacementRef(event.target.value)}
        >
          {placements.map((placement) => (
            <option key={placement.id} value={placement.placementRef}>
              {placement.placementRef}
              {placement.siteName ? " · " + placement.siteName : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-semibold" htmlFor="missed-date">
        Work date
        <input
          id="missed-date"
          aria-label="Work date"
          type="date"
          className={fieldClass}
          required
          value={workDate}
          onChange={(event) => setWorkDate(event.target.value)}
        />
        <span className="mt-1 block text-xs font-normal text-navy/70">{workDate ? formatAuDate(workDate) : "Day, month and year"}</span>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-sm font-semibold" htmlFor="missed-start">
          Start
          <input id="missed-start" aria-label="Start" className={fieldClass} value={start} onChange={(event) => setStart(event.target.value)} />
        </label>
        <label className="block text-sm font-semibold" htmlFor="missed-finish">
          Finish
          <input id="missed-finish" aria-label="Finish" className={fieldClass} value={finish} onChange={(event) => setFinish(event.target.value)} />
        </label>
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">Unpaid break</legend>
        <label className="mt-2 flex min-h-12 items-center gap-3 text-sm font-semibold">
          <input type="radio" name="missed-break" checked={breakMinutes === 0} onChange={() => setBreakMinutes(0)} />
          No break
        </label>
        <label className="mt-2 flex min-h-12 items-center gap-3 text-sm font-semibold">
          <input type="radio" name="missed-break" checked={breakMinutes === 30} onChange={() => setBreakMinutes(30)} />
          30-minute break
        </label>
        {breakMinutes === 0 ? (
          <fieldset className="mt-2 space-y-2">
            <legend className="text-sm font-semibold">If the shift is over 5 hours with no break</legend>
            <label className="flex min-h-12 items-start gap-3 text-sm font-semibold">
              <input type="radio" name="missed-through" checked={workThrough === "voluntary"} onChange={() => setWorkThrough("voluntary")} />
              Worker chose to work through
            </label>
            <label className="flex min-h-12 items-start gap-3 text-sm font-semibold">
              <input type="radio" name="missed-through" checked={workThrough === "host-required"} onChange={() => setWorkThrough("host-required")} />
              Builder/site required work-through
            </label>
          </fieldset>
        ) : null}
        {breakMinutes === 30 ? (
          <label className="mt-2 block text-sm font-semibold" htmlFor="missed-break-start">
            Break start time
            <input
              id="missed-break-start"
              aria-label="Break start"
              className={fieldClass}
              value={breakStart}
              onChange={(event) => setBreakStart(event.target.value)}
            />
          </label>
        ) : null}
      </fieldset>
      <label className="block text-sm font-semibold" htmlFor="missed-reason">
        Reason
        <input
          id="missed-reason"
          aria-label="Reason"
          className={fieldClass}
          maxLength={300}
          required
          placeholder="Worker missed the 7-day window"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
      </label>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
          {error}
        </p>
      ) : null}
      <button className="pill pill-teal w-full" disabled={pending}>
        {pending ? "Saving…" : "Save missed timesheet"}
      </button>
    </form>
  )
}

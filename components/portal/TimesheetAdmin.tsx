"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { adjustTimesheet, approveTimesheet, confirmHoursByPhone, markTimesheetQueried, saveSiteContactReply } from "@/app/portal/actions"
import { fieldClass } from "@/components/portal/ui"
import { STANDARD_BREAK_MINUTES, parseTime } from "@/lib/portal/hours"

export function TimesheetAdmin({
  sheetId,
  start,
  finish,
  breakMinutes,
  breakStart,
  workThrough,
  cribTaken,
  lafhaDays,
  vehicleKm,
  status,
  signed,
  siteContactStatus,
  siteContactNote,
}: {
  sheetId: string
  start: string
  finish: string
  breakMinutes: number
  breakStart?: string
  workThrough?: string
  cribTaken?: boolean | null
  lafhaDays?: number
  vehicleKm?: number
  status: string
  signed: boolean
  siteContactStatus?: string
  siteContactNote?: string
}) {
  const router = useRouter()
  const [startValue, setStartValue] = useState(start)
  const [finishValue, setFinishValue] = useState(finish)
  const [choice, setChoice] = useState<0 | 30>(breakMinutes === 0 ? 0 : STANDARD_BREAK_MINUTES)
  const [breakAt, setBreakAt] = useState(breakStart || "")
  const [through, setThrough] = useState(workThrough || "")
  const [crib, setCrib] = useState(cribTaken === false ? "no" : cribTaken === true ? "yes" : "")
  const [lafha, setLafha] = useState(String(lafhaDays || 0))
  const [km, setKm] = useState(String(vehicleKm || 0))
  const [error, setError] = useState("")
  const [phoneNote, setPhoneNote] = useState("")
  const [siteStatus, setSiteStatus] = useState(siteContactStatus || "pending")
  const [siteNote, setSiteNote] = useState(siteContactNote || "")
  const [pending, startTransition] = useTransition()
  const short = useMemo(() => {
    const startMin = parseTime(startValue)
    const finishMin = parseTime(finishValue)
    if (startMin === null || finishMin === null) return false
    const span = finishMin - startMin
    return span > 0 && span < 4 * 60
  }, [startValue, finishValue])
  const minutes = choice === 0 ? 0 : STANDARD_BREAK_MINUTES

  return (
    <div className="space-y-3">
      {status === "Awaiting sign-off" ? (
        <form
          className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3"
          data-testid="confirm-by-phone"
          onSubmit={(event) => {
            event.preventDefault()
            const note = phoneNote.trim()
            if (!note) {
              setError("Add a short note about the phone call.")
              return
            }
            startTransition(async () => {
              const result = await confirmHoursByPhone(sheetId, note)
              if (!result.ok) setError(result.error)
              else router.refresh()
            })
          }}
        >
          <p className="text-sm font-semibold">Confirmed by phone</p>
          <p className="text-sm text-navy/80">The supervisor was not on site. Add a short note from the call, then confirm.</p>
          <label className="block text-sm font-semibold" htmlFor="phone-note">
            Note
            <input
              id="phone-note"
              aria-label="Phone note"
              value={phoneNote}
              maxLength={200}
              placeholder="Spoke to the supervisor"
              onChange={(event) => setPhoneNote(event.target.value)}
              className={fieldClass}
            />
          </label>
          <button className="pill pill-teal w-full" disabled={pending}>
            {pending ? "Saving" : "Confirmed by phone"}
          </button>
        </form>
      ) : null}
    <form
      className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3"
      onSubmit={(event) => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        startTransition(async () => {
          const result =
            data.get("mode") === "query"
              ? await markTimesheetQueried(sheetId, String(data.get("note") || ""))
              : await adjustTimesheet(sheetId, {
                  start: startValue,
                  finish: finishValue,
                  breakMinutes: minutes,
                  breakStart: minutes === 0 ? undefined : breakAt,
                  workThrough: minutes === 0 ? through : undefined,
                  cribTaken: crib === "yes" ? true : crib === "no" ? false : null,
                  lafhaDays: Number(lafha) || 0,
                  vehicleKm: Number(km) || 0,
                  note: String(data.get("note") || ""),
                })
          if (!result.ok) setError(result.error)
          else router.refresh()
        })
      }}
    >
      <p className="text-sm font-semibold">Admin correction</p>
      <div className="grid grid-cols-2 gap-2">
        <input name="start" aria-label="Corrected start" value={startValue} onChange={(event) => setStartValue(event.target.value)} className={fieldClass} />
        <input name="finish" aria-label="Corrected finish" value={finishValue} onChange={(event) => setFinishValue(event.target.value)} className={fieldClass} />
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">Unpaid break</legend>
        <label className="mt-2 flex min-h-12 items-center gap-3 text-sm font-semibold">
          <input type="radio" name="admin-break" value="0" checked={minutes === 0} onChange={() => setChoice(0)} />
          No break
        </label>
        {minutes === 0 && !short ? (
          <fieldset className="mt-2 space-y-2">
            <legend className="text-sm font-semibold">Worked through meal break</legend>
            <label className="flex min-h-12 items-start gap-3 text-sm font-semibold">
              <input type="radio" name="admin-through" checked={through === "voluntary"} onChange={() => setThrough("voluntary")} />
              Worker chose to work through
            </label>
            <label className="flex min-h-12 items-start gap-3 text-sm font-semibold">
              <input type="radio" name="admin-through" checked={through === "host-required"} onChange={() => setThrough("host-required")} />
              Builder/site required work-through
            </label>
          </fieldset>
        ) : null}
        <label className="mt-2 block text-sm font-semibold" htmlFor="admin-crib">
          Crib break after 2h overtime
          <select id="admin-crib" className={fieldClass} value={crib} onChange={(event) => setCrib(event.target.value)}>
            <option value="">Not recorded</option>
            <option value="yes">Taken</option>
            <option value="no">Missed</option>
          </select>
        </label>
        <label className="mt-2 block text-sm font-semibold" htmlFor="admin-lafha">
          Living-away days
          <input id="admin-lafha" className={fieldClass} value={lafha} onChange={(event) => setLafha(event.target.value)} />
        </label>
        <label className="mt-2 block text-sm font-semibold" htmlFor="admin-km">
          Own-vehicle km
          <input id="admin-km" className={fieldClass} value={km} onChange={(event) => setKm(event.target.value)} />
        </label>
        <label className="mt-2 flex min-h-12 items-center gap-3 text-sm font-semibold">
          <input type="radio" name="admin-break" value="30" checked={minutes === STANDARD_BREAK_MINUTES} onChange={() => setChoice(STANDARD_BREAK_MINUTES)} />
          30-minute break
        </label>
        {minutes === STANDARD_BREAK_MINUTES ? (
          <label className="mt-2 block text-sm font-semibold" htmlFor="admin-break-start">
            Break start time
            <input
              id="admin-break-start"
              aria-label="Break start"
              value={breakAt}
              placeholder="12:00"
              onChange={(event) => setBreakAt(event.target.value)}
              className={fieldClass}
            />
          </label>
        ) : null}
      </fieldset>
      <input name="note" aria-label="Correction note" placeholder="Reason for this correction" className={fieldClass} />
      {error ? <p role="alert" className="text-sm font-semibold text-[#B91C1C]">{error}</p> : null}
      <button name="mode" value="correct" className="pill pill-teal w-full" disabled={pending}>
        Save correction
      </button>
      <button name="mode" value="query" className="pill pill-line-dark w-full" disabled={pending}>
        Mark queried
      </button>
      {status === "Approved" ? (
        <p className="text-sm font-semibold">Approved for pay. The worker can&apos;t change these hours.</p>
      ) : status === "Awaiting sign-off" ? (
        <p className="text-sm font-semibold">Waiting for the site to confirm, or confirm by phone above.</p>
      ) : (
        <button
          type="button"
          className="pill pill-dark w-full"
          disabled={pending || !signed}
          onClick={() => {
            startTransition(async () => {
              const result = await approveTimesheet(sheetId)
              if (!result.ok) setError(result.error)
              else router.refresh()
            })
          }}
        >
          {signed ? "Approve for pay" : "Needs a supervisor signature"}
        </button>
      )}
    </form>
    <form
      className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3"
      data-testid="site-contact-reply"
      onSubmit={(event) => {
        event.preventDefault()
        startTransition(async () => {
          const result = await saveSiteContactReply(sheetId, siteStatus, siteNote)
          if (!result.ok) setError(result.error)
          else router.refresh()
        })
      }}
    >
      <p className="text-sm font-semibold">Thursday site-contact reply</p>
      <label className="block text-sm font-semibold" htmlFor="site-contact-status">
        Status
        <select
          id="site-contact-status"
          aria-label="Site contact status"
          className={fieldClass}
          value={siteStatus}
          onChange={(event) => setSiteStatus(event.target.value)}
        >
          <option value="pending">Pending</option>
          <option value="confirmed">Confirmed</option>
          <option value="disputed">Disputed</option>
        </select>
      </label>
      <label className="block text-sm font-semibold" htmlFor="site-contact-note">
        Note
        <input
          id="site-contact-note"
          aria-label="Site contact note"
          value={siteNote}
          maxLength={300}
          onChange={(event) => setSiteNote(event.target.value)}
          className={fieldClass}
        />
      </label>
      <button className="pill pill-line-dark w-full" disabled={pending}>
        Save site-contact reply
      </button>
    </form>
    </div>
  )
}

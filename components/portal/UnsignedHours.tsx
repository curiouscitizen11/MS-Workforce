"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { chaseUnsignedHours } from "@/app/portal/actions"
import { formatDate } from "@/lib/portal/dates"
import { daysSinceLabel, type UnsignedRow } from "@/lib/portal/unsigned"

const toneClass = {
  calm: "bg-navy/5 text-navy",
  amber: "bg-[#FEF3C7] text-[#9A3412]",
  red: "bg-[#FEE2E2] text-[#991B1B]",
} as const

export function UnsignedHours({ rows }: { rows: UnsignedRow[] }) {
  if (!rows.length) {
    return <p className="rounded-2xl border border-navy/10 bg-white px-3 py-3 text-sm font-semibold">Nothing is waiting for a signature.</p>
  }
  return (
    <ul className="space-y-2">
      {rows.map((row) => (
        <li key={row.key} className="rounded-2xl border border-navy/10 bg-white p-3" data-tone={row.tone} data-testid="unsigned-row">
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <div className="min-w-0">
              <p className="text-xs text-navy/70">Worker</p>
              <p className="truncate font-semibold">{row.workerName}</p>
            </div>
            <div>
              <p className="text-xs text-navy/70">Date</p>
              <p className="font-semibold">{formatDate(row.date)}</p>
            </div>
            <div className="min-w-0">
              <p className="text-xs text-navy/70">Builder or site</p>
              <p className="truncate font-semibold">{row.builderOrSite}</p>
            </div>
            <div>
              <p className="text-xs text-navy/70">Days since the shift</p>
              <p className={"mt-1 inline-flex min-h-8 items-center rounded-full px-3 text-sm font-semibold " + toneClass[row.tone]}>
                {daysSinceLabel(row.daysSince)}
              </p>
            </div>
          </div>
          <div className="mt-2">
            {row.action === "open" && row.timesheetId ? (
              <Link href={"/portal/timesheet/" + row.timesheetId} className="inline-flex min-h-12 items-center text-sm font-semibold text-teal-600 underline">
                Open
              </Link>
            ) : row.source === "shift-offer" ? (
              <ChaseShift offerId={row.sourceId} />
            ) : (
              <Link href={"/portal/admin/workers/" + row.workerId} className="inline-flex min-h-12 items-center text-sm font-semibold text-teal-600 underline">
                Chase
              </Link>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

function ChaseShift({ offerId }: { offerId: string }) {
  const [error, setError] = useState("")
  const [done, setDone] = useState(false)
  const [pending, startTransition] = useTransition()
  return (
    <div>
      <button
        type="button"
        className="inline-flex min-h-12 items-center text-sm font-semibold text-teal-600 underline disabled:opacity-60"
        disabled={pending || done}
        onClick={() => {
          setError("")
          startTransition(async () => {
            const result = await chaseUnsignedHours(offerId)
            if (!result.ok) setError(result.error)
            else setDone(true)
          })
        }}
      >
        {pending ? "Sending" : done ? "Chased" : "Chase"}
      </button>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
          {error}
        </p>
      ) : null}
    </div>
  )
}

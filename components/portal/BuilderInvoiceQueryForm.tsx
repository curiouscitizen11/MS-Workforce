"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { submitBuilderInvoiceQuery } from "@/app/portal/actions"
import { fieldClass } from "@/components/portal/ui"

export function BuilderInvoiceQueryForm({
  invoiceId,
  lineId,
  timesheetId,
  label,
}: {
  invoiceId: string
  lineId?: string
  timesheetId?: string
  label: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [pending, start] = useTransition()

  if (!open) {
    return (
      <button type="button" className="pill pill-line-dark mt-3 w-full" onClick={() => setOpen(true)}>
        Query hours
      </button>
    )
  }

  return (
    <form
      className="mt-3 space-y-3"
      data-testid="builder-query-form"
      onSubmit={(event) => {
        event.preventDefault()
        setError("")
        start(async () => {
          const result = await submitBuilderInvoiceQuery({ invoiceId, lineId, timesheetId, note })
          if (!result.ok) setError(result.error)
          else {
            setNote("")
            setOpen(false)
            router.refresh()
          }
        })
      }}
    >
      <p className="text-sm font-semibold">{label}</p>
      <label className="block text-sm font-semibold" htmlFor={"query-note-" + (lineId || timesheetId || invoiceId)}>
        Short note
        <textarea
          id={"query-note-" + (lineId || timesheetId || invoiceId)}
          className={fieldClass + " min-h-24 py-3"}
          value={note}
          maxLength={300}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
          {error}
        </p>
      ) : null}
      <button className="pill pill-teal w-full" disabled={pending}>
        {pending ? "Sending…" : "Send query"}
      </button>
      <button type="button" className="pill pill-line-dark w-full" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  )
}

"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { submitBuilderInvoiceQuery } from "@/app/portal/actions"
import { fieldClass } from "@/components/portal/ui"

export function BuilderInvoiceQueryForm({
  invoiceId,
  lineId,
  timesheetId,
}: {
  invoiceId: string
  lineId?: string
  timesheetId?: string
  label?: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const [thanks, setThanks] = useState(false)
  const [pending, start] = useTransition()
  const thanksKey = "msw-hours-check-" + invoiceId + "-" + (lineId || timesheetId || "invoice")

  useEffect(() => {
    if (sessionStorage.getItem(thanksKey) === "1") setThanks(true)
  }, [thanksKey])

  if (thanks) {
    return (
      <p className="mt-3 text-sm" data-testid="builder-hours-check-thanks">
        Thanks, we&apos;ll get back to you before the invoice is sent on Monday.
      </p>
    )
  }

  if (!open) {
    return (
      <button type="button" className="pill pill-line-dark mt-3 w-full" onClick={() => setOpen(true)}>
        Check hours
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
            sessionStorage.setItem(thanksKey, "1")
            setThanks(true)
            router.refresh()
          }
        })
      }}
    >
      <label className="block text-sm font-semibold" htmlFor={"query-note-" + (lineId || timesheetId || invoiceId)}>
        What doesn&apos;t look right?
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
        {pending ? "Sending…" : "Send"}
      </button>
      <button type="button" className="pill pill-line-dark w-full" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </form>
  )
}

"use client"

import { useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  markAdminInvoiceIssued,
  markAdminInvoicePaid,
  resolveAdminInvoiceQuery,
  unlockAdminInvoice,
} from "@/app/portal/actions"
import { fieldClass } from "@/components/portal/ui"
import { addDays } from "@/lib/portal/dates"
import type { InvoiceDraft, InvoiceQuery } from "@/lib/portal/types"

function plusFourteen(issueDate: string): string {
  return issueDate ? addDays(issueDate, 14) : ""
}

export function AdminInvoiceIssueForm({ draft, queries }: { draft: InvoiceDraft; queries: InvoiceQuery[] }) {
  const router = useRouter()
  const issued = draft.status === "issued" || draft.status === "paid" || draft.status === "entered-in-xero"
  const locked = issued && draft.locked !== false
  const plannedIssue = draft.issueDate || addDays(draft.payWeekEnd, 5)
  const [xeroInvoiceNumber, setXeroInvoiceNumber] = useState(draft.xeroInvoiceNumber || "")
  const [issueDate, setIssueDate] = useState(plannedIssue)
  const [dueDate, setDueDate] = useState(draft.issueDate ? draft.dueDate : plusFourteen(plannedIssue))
  const [paidOn, setPaidOn] = useState(draft.paidOn || "")
  const [unlockReason, setUnlockReason] = useState("")
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [confirmIssue, setConfirmIssue] = useState(false)
  const [pending, start] = useTransition()
  const autoDue = useMemo(() => plusFourteen(issueDate), [issueDate])

  return (
    <div className="space-y-4">
      {queries.length ? (
        <section className="space-y-2 rounded-2xl border border-navy/10 bg-white p-3" data-testid="admin-invoice-queries">
          <p className="text-sm font-semibold">Hours checks</p>
          {queries.map((query) => (
            <div key={query.id} className="rounded-2xl bg-[#f4f7fb] px-3 py-3 text-sm">
              <p>{query.note}</p>
              <p className="mt-1 text-xs text-navy/70">
                {query.createdByName} · {query.status === "open" ? "Open" : "Resolved"}
              </p>
              {query.status === "open" ? (
                <button
                  type="button"
                  className="pill pill-line-dark mt-3 w-full"
                  disabled={pending}
                  onClick={() => {
                    setError("")
                    setSuccess("")
                    start(async () => {
                      const result = await resolveAdminInvoiceQuery(query.id)
                      if (!result.ok) setError(result.error)
                      else {
                        setSuccess("Hours check marked resolved.")
                        router.refresh()
                      }
                    })
                  }}
                >
                  Mark resolved
                </button>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      {success ? (
        <p role="status" className="text-sm font-semibold text-teal-600">
          {success}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
          {error}
        </p>
      ) : null}

      {draft.status !== "void" && (!issued || !locked) ? (
        <form
          className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3"
          data-testid="admin-mark-issued"
          onSubmit={(event) => {
            event.preventDefault()
            setError("")
            setSuccess("")
            if (!confirmIssue) {
              setConfirmIssue(true)
              return
            }
            start(async () => {
              const result = await markAdminInvoiceIssued(draft.id, {
                xeroInvoiceNumber,
                issueDate,
                dueDate: dueDate || autoDue,
              })
              if (!result.ok) setError(result.error)
              else {
                setConfirmIssue(false)
                setSuccess("Marked as issued. The invoice is now locked.")
                router.refresh()
              }
            })
          }}
        >
          <p className="text-sm font-semibold">Mark as issued</p>
          <p className="text-xs text-navy/70">Monday send. Due date is +14 days.</p>
          {confirmIssue ? (
            <p className="text-xs text-navy/70">Confirm to lock this invoice.</p>
          ) : null}
          <label className="block text-sm font-semibold" htmlFor="xero-invoice-number">
            Xero invoice number
            <input
              id="xero-invoice-number"
              className={fieldClass}
              value={xeroInvoiceNumber}
              onChange={(event) => setXeroInvoiceNumber(event.target.value)}
            />
          </label>
          <label className="block text-sm font-semibold" htmlFor="issue-date">
            Issue date
            <input
              id="issue-date"
              type="date"
              className={fieldClass}
              value={issueDate}
              onChange={(event) => {
                const next = event.target.value
                setIssueDate(next)
                setDueDate(plusFourteen(next))
              }}
            />
          </label>
          <label className="block text-sm font-semibold" htmlFor="due-date">
            Due date
            <input id="due-date" type="date" className={fieldClass} value={dueDate} onChange={(event) => setDueDate(event.target.value)} />
          </label>
          <button className="pill pill-teal w-full" disabled={pending}>
            {pending ? "Saving…" : confirmIssue ? "Confirm mark as issued" : "Mark as issued"}
          </button>
        </form>
      ) : null}

      {issued && locked && draft.status !== "paid" ? (
        <form
          className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3"
          onSubmit={(event) => {
            event.preventDefault()
            setError("")
            setSuccess("")
            start(async () => {
              const result = await markAdminInvoicePaid(draft.id, paidOn)
              if (!result.ok) setError(result.error)
              else {
                setSuccess("Marked as paid.")
                router.refresh()
              }
            })
          }}
        >
          <p className="text-sm font-semibold">Mark as paid</p>
          <label className="block text-sm font-semibold" htmlFor="paid-on">
            Paid date
            <input id="paid-on" type="date" className={fieldClass} value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
          </label>
          <button className="pill pill-line-dark w-full" disabled={pending}>
            {pending ? "Saving…" : "Mark as paid"}
          </button>
        </form>
      ) : null}

      {issued && locked ? (
        <form
          className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3"
          onSubmit={(event) => {
            event.preventDefault()
            setError("")
            setSuccess("")
            start(async () => {
              const result = await unlockAdminInvoice(draft.id, unlockReason)
              if (!result.ok) setError(result.error)
              else {
                setUnlockReason("")
                setSuccess("Invoice unlocked. The reason is saved in the log.")
                router.refresh()
              }
            })
          }}
        >
          <p className="text-sm font-semibold">Unlock issued invoice</p>
          <p className="text-xs text-navy/70">Unlock needs a reason. It is logged.</p>
          <label className="block text-sm font-semibold" htmlFor="unlock-reason">
            Reason
            <input
              id="unlock-reason"
              className={fieldClass}
              value={unlockReason}
              maxLength={300}
              onChange={(event) => setUnlockReason(event.target.value)}
            />
          </label>
          <button className="pill pill-line-dark w-full" disabled={pending}>
            Unlock with reason
          </button>
        </form>
      ) : null}
    </div>
  )
}

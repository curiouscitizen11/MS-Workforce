"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { createWeekDraftInvoices, voidAdminDraftInvoice } from "@/app/portal/actions"
import { fieldClass } from "@/components/portal/ui"
import { formatAuDate, formatSydneyDateTime } from "@/lib/portal/dates"
import { formatMoney } from "@/lib/portal/invoices"
import type { InvoiceDraft } from "@/lib/portal/types"

export function DraftInvoicesAdmin({
  payWeek,
  drafts,
  eligibleCount,
}: {
  payWeek: string
  drafts: InvoiceDraft[]
  eligibleCount: number
}) {
  const router = useRouter()
  const [error, setError] = useState("")
  const [voidReason, setVoidReason] = useState("")
  const [voidId, setVoidId] = useState("")
  const [pending, start] = useTransition()
  const live = drafts.filter((draft) => draft.status !== "void")
  const voided = drafts.filter((draft) => draft.status === "void")

  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3">
        <p className="text-sm font-semibold">Pay week {payWeek.split(" to ").map(formatAuDate).join(" to ")}</p>
        <p className="text-sm text-navy/80">
          {eligibleCount} approved timesheet{eligibleCount === 1 ? "" : "s"} ready to invoice. Drafts stay in this tool. Xero issues the final invoice.
        </p>
        <p className="text-sm text-navy/80">
          Invoice date is Thursday. Hold the final send in Xero until Monday after the builder&apos;s 2-business-day query window, unless the builder has already confirmed.
        </p>
        {error ? (
          <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          className="pill pill-teal w-full"
          disabled={pending || eligibleCount === 0}
          onClick={() => {
            setError("")
            start(async () => {
              const result = await createWeekDraftInvoices(payWeek)
              if (!result.ok) setError(result.error)
              else router.refresh()
            })
          }}
        >
          {pending ? "Creating…" : "Create draft invoices"}
        </button>
        {live.length ? (
          <a className="pill pill-line-dark w-full" href={"/api/portal/admin/invoices/csv?week=" + encodeURIComponent(payWeek)}>
            Download Xero invoice CSV for this week
          </a>
        ) : null}
      </section>
      <ul className="space-y-2">
        {live.map((draft) => (
          <li key={draft.id} className="rounded-2xl border border-navy/10 bg-white p-3">
            <a href={"/portal/admin/invoices/" + draft.id} className="block min-h-12">
              <span className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold">{draft.builderName}</span>
                <span className="portal-chip portal-chip-pending">
                  {draft.status === "paid" ? "PAID" : draft.status === "issued" || draft.status === "entered-in-xero" ? "ISSUED" : "DRAFT"}
                </span>
              </span>
              <span className="mt-1 block text-xs text-navy/70">
                {draft.draftNumber} · {formatAuDate(draft.invoiceDate)} · due {formatAuDate(draft.dueDate)}
              </span>
              <span className="mt-1 block text-sm font-semibold">
                {formatMoney(draft.subtotal)} ex GST · {formatMoney(draft.gst)} GST · {formatMoney(draft.total)} incl GST
              </span>
              <span className="mt-1 block text-xs text-navy/70">
                Builder reply: {draft.builderReplyStatus} · {draft.lines.length} line{draft.lines.length === 1 ? "" : "s"}
              </span>
            </a>
            <a className="pill pill-line-dark mt-3 w-full" href={"/api/portal/admin/invoices/" + draft.id + "/pdf"}>
              Download PDF
            </a>
            <button
              type="button"
              className="pill pill-line-dark mt-3 w-full"
              onClick={() => setVoidId(draft.id)}
            >
              Void this draft
            </button>
          </li>
        ))}
      </ul>
      {voidId ? (
        <form
          className="space-y-3 rounded-2xl border border-navy/10 bg-white p-3"
          onSubmit={(event) => {
            event.preventDefault()
            start(async () => {
              const result = await voidAdminDraftInvoice(voidId, voidReason)
              if (!result.ok) setError(result.error)
              else {
                setVoidId("")
                setVoidReason("")
                router.refresh()
              }
            })
          }}
        >
          <p className="text-sm font-semibold">Void draft and release its timesheets</p>
          <label className="block text-sm font-semibold" htmlFor="void-reason">
            Reason
            <input
              id="void-reason"
              aria-label="Void reason"
              className={fieldClass}
              value={voidReason}
              maxLength={300}
              onChange={(event) => setVoidReason(event.target.value)}
            />
          </label>
          <button className="pill pill-teal w-full" disabled={pending}>
            Confirm void
          </button>
        </form>
      ) : null}
      {voided.length ? (
        <section className="space-y-2">
          <p className="text-sm font-semibold">Voided drafts</p>
          {voided.map((draft) => (
            <div key={draft.id} className="rounded-2xl bg-white px-3 py-3 text-sm">
              <p>
                {draft.draftNumber} · {draft.builderName} · voided {draft.voidedAt ? formatSydneyDateTime(draft.voidedAt) : ""}
                {draft.voidReason ? " · " + draft.voidReason : ""}
              </p>
              <a className="pill pill-line-dark mt-3 w-full" href={"/api/portal/admin/invoices/" + draft.id + "/pdf"}>
                Download PDF
              </a>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  )
}

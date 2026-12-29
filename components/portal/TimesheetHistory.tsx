import { formatSydneyDateTime } from "@/lib/portal/dates"
import { formatHours } from "@/lib/portal/hours"
import type { Timesheet } from "@/lib/portal/types"

export function TimesheetHistory({ sheet }: { sheet: Timesheet }) {
  const original = sheet.originalSigned
  const snapshot = sheet.rateSnapshot
  return (
    <div className="space-y-3">
      {snapshot ? (
        <section className="rounded-2xl border border-navy/10 bg-white p-3" data-testid="rate-snapshot">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-navy/70">Locked rate snapshot</p>
          <p className="mt-1 text-sm">
            Pay ${snapshot.payRateUsed.toFixed(2)}/hr · Charge ${snapshot.chargeRateUsed.toFixed(2)}/hr
          </p>
          <p className="text-sm text-navy/70">
            {snapshot.faresApplicable ? "Fares apply" : "Fares do not apply"} · Source: {snapshot.rateSource}
          </p>
          <p className="text-sm text-navy/70">Locked {formatSydneyDateTime(snapshot.snapshotAt)}</p>
        </section>
      ) : null}
      {original ? (
        <section className="rounded-2xl border border-navy/10 bg-white p-3" data-testid="original-signed">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-navy/70">Original signed version</p>
          <p className="mt-1 text-sm font-semibold">
            {original.start}–{original.finish} · {formatHours(original.totalHours)} hours
          </p>
          {original.supervisorName ? <p className="text-sm">{original.supervisorName}</p> : null}
          {original.supervisorEmail ? <p className="text-sm text-navy/70">{original.supervisorEmail}</p> : null}
          {original.signaturePng ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={original.signaturePng}
              alt={"Original signature of " + (original.supervisorName || "the supervisor")}
              className="mt-2 h-16 w-full rounded-md bg-[#0b1a2e] object-contain"
            />
          ) : (
            <p className="text-sm text-navy/70">No signature image on the original version.</p>
          )}
        </section>
      ) : null}
      {sheet.corrections?.length ? (
        <section className="rounded-2xl border border-navy/10 bg-white p-3" data-testid="correction-history">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-navy/70">Correction history</p>
          <ol className="mt-2 space-y-3">
            {sheet.corrections.map((correction, index) => (
              <li key={correction.at + index} className="text-sm">
                <p className="font-semibold">
                  Version {index + 2}: {correction.start}–{correction.finish} · {formatHours(correction.totalHours)} hours
                </p>
                <p className="text-navy/70">
                  {correction.editorName} · {formatSydneyDateTime(correction.at)}
                </p>
                <p>{correction.reason}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      {sheet.siteContactStatus ? (
        <p className="text-sm font-semibold" data-testid="site-contact-status">
          Thursday site contact: {sheet.siteContactStatus}
          {sheet.siteContactNote ? " · " + sheet.siteContactNote : ""}
        </p>
      ) : null}
    </div>
  )
}

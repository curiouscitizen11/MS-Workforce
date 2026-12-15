import { formatAuDate } from "@/lib/portal/dates"
import { hasWorkLimit } from "@/lib/portal/expiring"

export function WorkLimitBadge({ limitation }: { limitation?: string | null }) {
  if (!hasWorkLimit(limitation)) return null
  return <span className="portal-chip portal-chip-soon">Work limit</span>
}

export function VisaFacts({
  visaType,
  workLimitation,
  visaExpiry,
}: {
  visaType?: string | null
  workLimitation?: string | null
  visaExpiry?: string | null
}) {
  if (!visaType && !workLimitation && !visaExpiry) return null
  return (
    <section className="space-y-2 rounded-2xl bg-white px-3 py-3" aria-label="Visa">
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-sm font-semibold">Visa</h2>
        <WorkLimitBadge limitation={workLimitation} />
      </div>
      {visaType ? (
        <p className="text-sm">
          <span className="text-navy/70">Visa type · </span>
          {visaType}
        </p>
      ) : null}
      {workLimitation ? (
        <p className="text-sm">
          <span className="text-navy/70">Work limitation · </span>
          {workLimitation}
        </p>
      ) : null}
      {visaExpiry ? (
        <p className="text-sm">
          <span className="text-navy/70">Expiry · </span>
          {formatAuDate(visaExpiry)}
        </p>
      ) : null}
    </section>
  )
}

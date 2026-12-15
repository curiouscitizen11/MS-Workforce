import Link from "next/link"
import { WorkLimitBadge } from "@/components/portal/VisaFacts"
import { formatAuDate } from "@/lib/portal/dates"
import { daysLeftText, EXPIRING_PAGE_PATH, type ExpiryFilter, type ExpiryRow } from "@/lib/portal/expiring"

const FILTERS: { id: ExpiryFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "expired", label: "Expired" },
  { id: "14", label: "Next 14 days" },
]

const TONE_LABEL = {
  expired: "Expired",
  soon: "Due soon",
  later: "Coming up",
} as const

function filterHref(id: ExpiryFilter) {
  if (id === "all") return EXPIRING_PAGE_PATH
  return EXPIRING_PAGE_PATH + "?filter=" + id
}

function emptyText(filter: ExpiryFilter) {
  if (filter === "expired") return "Nothing has expired."
  if (filter === "14") return "Nothing is due in the next 14 days."
  return "Nothing expires in the next 60 days, and nothing is already expired."
}

export function ExpiringList({ rows, filter }: { rows: ExpiryRow[]; filter: ExpiryFilter }) {
  return (
    <div className="space-y-4">
      <nav aria-label="Filter the list" className="flex flex-wrap gap-2">
        {FILTERS.map((item) => {
          const on = item.id === filter
          return (
            <Link
              key={item.id}
              href={filterHref(item.id)}
              aria-current={on ? "page" : undefined}
              className={"portal-yn " + (on ? "portal-yn-on" : "")}
            >
              {item.label}
            </Link>
          )
        })}
      </nav>
      {rows.length ? (
        <ul className="space-y-2" data-testid="expiring-list">
          {rows.map((row) => (
            <li key={row.workerId + ":" + row.item + ":" + row.date} className="rounded-2xl bg-white px-3 py-3">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{row.workerName}</span>
                  <span className="mt-1 block text-sm">{row.item}</span>
                  {row.visaType ? (
                    <span className="mt-1 block text-sm">
                      <span className="text-navy/70">Visa type · </span>
                      {row.visaType}
                    </span>
                  ) : null}
                  {row.workLimitation ? (
                    <span className="mt-1 block text-sm">
                      <span className="text-navy/70">Work limitation · </span>
                      {row.workLimitation}
                    </span>
                  ) : null}
                  <span className="mt-1 block text-xs text-navy/70">
                    {formatAuDate(row.date)} · {daysLeftText(row.daysLeft)}
                  </span>
                </span>
                <span className="flex flex-none flex-col items-end gap-2">
                  <span className={"portal-chip portal-chip-" + row.tone}>{TONE_LABEL[row.tone]}</span>
                  <WorkLimitBadge limitation={row.workLimitation} />
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-2xl bg-white p-4 text-sm">{emptyText(filter)}</p>
      )}
    </div>
  )
}

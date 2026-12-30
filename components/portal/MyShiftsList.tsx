import Link from "next/link"
import { StatusChip, type ChipLevel } from "@/components/portal/ui"
import type { WorkerShiftRow } from "@/lib/portal/worker-shifts"
import type { TimesheetStatus } from "@/lib/portal/types"

function statusLevel(status: TimesheetStatus): ChipLevel {
  if (status === "Approved") return "ok"
  if (status === "Queried") return "warning"
  if (status === "Awaiting sign-off" || status === "Confirmed by phone") return "pending"
  return "neutral"
}

export function MyShiftsList({ rows, emptyText = "No shifts logged yet." }: { rows: WorkerShiftRow[]; emptyText?: string }) {
  if (!rows.length) {
    return (
      <p className="rounded-2xl border border-navy/10 bg-white px-3 py-4 text-sm" data-testid="my-shifts-empty">
        {emptyText}
      </p>
    )
  }
  return (
    <ul className="space-y-2" data-testid="my-shifts-list">
      {rows.map((row) => (
        <li key={row.id}>
          <Link href={"/portal/timesheet/" + row.id} className="block min-h-12 rounded-2xl border border-navy/10 bg-white p-3">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="whitespace-nowrap text-sm font-semibold">{row.workDateLabel}</span>
              <span className="shrink-0 whitespace-nowrap">
                <StatusChip level={statusLevel(row.status)}>{row.status}</StatusChip>
              </span>
            </span>
            <span className="mt-1 block text-sm">
              {row.site}
              {row.suburb && row.suburb !== row.site ? " · " + row.suburb : ""}
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-navy/80">
              <span className="whitespace-nowrap">{row.start}-{row.finish}</span>
              <span className="whitespace-nowrap">{row.breakLabel}</span>
              <span className="whitespace-nowrap rounded-full border border-navy/10 px-2 py-0.5">{row.hoursLabel}</span>
            </span>
            {row.stampedLabel ? <span className="mt-1 block text-xs text-navy/70">{row.stampedLabel}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  )
}

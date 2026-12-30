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
            <span className="flex items-start justify-between gap-2">
              <span className="text-sm font-semibold">{row.workDateLabel}</span>
              <StatusChip level={statusLevel(row.status)}>{row.status}</StatusChip>
            </span>
            <span className="mt-1 block text-sm">
              {row.site}
              {row.suburb && row.suburb !== row.site ? " · " + row.suburb : ""}
            </span>
            <span className="mt-1 block text-sm text-navy/80">
              {row.start}-{row.finish} · {row.breakLabel} · {row.hoursLabel}
            </span>
            {row.stampedLabel ? <span className="mt-1 block text-xs text-navy/70">{row.stampedLabel}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  )
}

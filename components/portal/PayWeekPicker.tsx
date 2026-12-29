import { addDays, formatAuDate } from "@/lib/portal/dates"
import { weekContaining } from "@/lib/portal/pay"

export function nearbyPayWeeks(currentLabel: string, count = 8): string[] {
  const start = currentLabel.split(" to ")[0]
  const week = weekContaining(start)
  const labels: string[] = []
  for (let index = -count; index <= 2; index += 1) {
    labels.push(weekContaining(addDays(week.start, index * 7)).label)
  }
  return labels
}

export function PayWeekPicker({
  payWeek,
  basePath,
}: {
  payWeek: string
  basePath: string
}) {
  const week = weekContaining(payWeek.split(" to ")[0] || payWeek)
  const previous = weekContaining(addDays(week.start, -7)).label
  const next = weekContaining(addDays(week.start, 7)).label
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">
        Pay week {formatAuDate(week.start)} to {formatAuDate(week.end)}
      </p>
      <p className="text-sm text-navy/80">
        Thursday to Wednesday, Wednesday 6 pm cut-off, paid {formatAuDate(week.payDay)}.
      </p>
      <div className="grid grid-cols-2 gap-2">
        <a className="pill pill-line-dark w-full" href={basePath + "?week=" + encodeURIComponent(previous)}>
          Previous week
        </a>
        <a className="pill pill-line-dark w-full" href={basePath + "?week=" + encodeURIComponent(next)}>
          Next week
        </a>
      </div>
    </div>
  )
}

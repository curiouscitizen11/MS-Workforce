import type { Metadata } from "next"
import { PayrollAdmin } from "@/components/portal/PayrollAdmin"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { payRunWeek } from "@/lib/portal/pay"
import { activePayrollExport, approvedPayrollSheets, lateApprovedPayrollSheets, previewPayrollLines } from "@/lib/portal/payroll-admin"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"
import type { PayrollLine } from "@/lib/portal/types"

export const metadata: Metadata = { title: "Payroll summary" }
export const dynamic = "force-dynamic"

export default async function AdminPayrollPage({ searchParams }: { searchParams: { week?: string | string[] } }) {
  await requireAdmin()
  const query = await Promise.resolve(searchParams)
  const requested = typeof query.week === "string" ? query.week : Array.isArray(query.week) ? query.week[0] : ""
  const week = payRunWeek(new Date())
  const payWeek = requested || week.label
  const store = await getStore()
  const [approved, active, allExports] = await Promise.all([
    approvedPayrollSheets(store, payWeek),
    activePayrollExport(store, payWeek),
    store.payrollExports.all(),
  ])
  const preview = previewPayrollLines(approved.filter((sheet) => !sheet.payrollExportId || sheet.payrollExportId === active?.id))
  const previewLines = preview.lines.filter((line): line is PayrollLine => !("error" in line))
  const lateApproved = active ? await lateApprovedPayrollSheets(store, payWeek, active.id) : []
  return (
    <div className="portal-admin-billing space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Admin"
        title="Payroll summary"
        text="Check approved hours, the 4-hour pay minimum, 30-minute rounding, fares and the super check figure before you enter them in Xero."
      />
      <PayrollAdmin
        payWeek={payWeek}
        previewLines={previewLines}
        previewError={preview.error || ""}
        active={active}
        lateApproved={lateApproved.map((sheet) => ({
          id: sheet.id,
          workerName: sheet.workerName,
          workDate: sheet.workDate,
          hours: sheet.totalHours,
        }))}
        voided={allExports.filter((row) => row.payWeek === payWeek && row.status === "void")}
      />
    </div>
  )
}

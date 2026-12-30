import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { MyShiftsList } from "@/components/portal/MyShiftsList"
import { WaitingForApproval } from "@/components/portal/Waiting"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { requireUser } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"
import { workerShiftRows } from "@/lib/portal/worker-shifts"

export const metadata: Metadata = { title: "My Shifts" }
export const dynamic = "force-dynamic"

export default async function MyShiftsPage() {
  const { worker } = await requireUser()
  if (worker.role !== "worker") redirect("/portal/admin")
  if (worker.status === "Applicant" || worker.status === "Onboarding") {
    return (
      <div className="space-y-4">
        <Heading kicker="Hours" title="My Shifts" />
        <WaitingForApproval done={Boolean(worker.onboardingSubmitted)} inductionPassed={Boolean(worker.inductionPassed)} />
      </div>
    )
  }
  const sheets = await (await getStore()).timesheets.forWorker(worker.id)
  const rows = workerShiftRows(sheets, worker.id)
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading kicker="Hours" title="My Shifts" text="Your recent timesheets, with Sydney times and Australian dates." />
      <MyShiftsList rows={rows} />
      <Link href="/portal/timesheet" className="pill pill-teal w-full">
        Log hours
      </Link>
      <Link href="/portal" className="pill pill-line-dark w-full">
        Back to Home
      </Link>
    </div>
  )
}

import type { Metadata } from "next"
import { JoinForm } from "@/components/portal/JoinForm"
import { Heading } from "@/components/portal/ui"

export const metadata: Metadata = { title: { absolute: "Join MS Workforce" } }

export default function ApplyPage() {
  return (
    <div className="space-y-4">
      <Heading kicker="Join" title="Join MS Workforce" text="Takes about 2 minutes." />
      <JoinForm />
    </div>
  )
}

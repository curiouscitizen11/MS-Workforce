import type { Metadata } from "next"
import { JoinForm } from "@/components/portal/JoinForm"
import { Heading } from "@/components/portal/ui"
import { readInviteToken } from "@/lib/portal/invite"
import { formatAuMobile } from "@/lib/portal/phone"

export const metadata: Metadata = { title: { absolute: "Join MS Workforce" } }

export default async function JoinPage({ searchParams }: { searchParams: { invite?: string | string[] } }) {
  const query = await Promise.resolve(searchParams)
  const raw = query.invite
  const token = Array.isArray(raw) ? raw[0] : raw || ""
  const invite = token ? readInviteToken(token) : null
  const ready = invite?.ok ? invite : null
  return (
    <div className="space-y-4">
      <Heading kicker="Join" title="Join MS Workforce" text="Takes about 2 minutes." />
      <JoinForm
        initialName={ready?.name || ""}
        initialMobile={ready ? formatAuMobile(ready.mobile) : ""}
        inviteToken={ready ? token : ""}
        expired={Boolean(token) && !ready}
      />
    </div>
  )
}

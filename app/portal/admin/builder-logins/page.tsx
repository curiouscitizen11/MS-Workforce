import type { Metadata } from "next"
import { BuilderLoginsAdmin } from "@/components/portal/BuilderLoginsAdmin"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { listBuilderLogins } from "@/lib/portal/builder-auth"
import { isMock } from "@/lib/portal/config"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Builder logins" }
export const dynamic = "force-dynamic"

export default async function AdminBuilderLoginsPage() {
  await requireAdmin()
  const store = await getStore()
  const [builders, logins] = await Promise.all([store.builders.all(), listBuilderLogins(store)])
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Admin"
        title="Builder logins"
        text="Create or turn off a login for one builder contact. Each login can only see that builder's placements."
      />
      <BuilderLoginsAdmin
        builders={builders.map((builder) => ({ id: builder.id, name: builder.name }))}
        logins={logins.map((login) => ({
          id: login.id,
          builderId: login.builderId,
          builderName: login.builderName,
          name: login.name,
          email: login.email,
          status: login.status,
          createdAt: login.createdAt,
        }))}
      />
    </div>
  )
}

import type { Metadata } from "next"
import { ClientSettingsAdmin } from "@/components/portal/ClientSettingsAdmin"
import { DemoBanner, Heading } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { requireAdmin } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"

export const metadata: Metadata = { title: "Client settings" }
export const dynamic = "force-dynamic"

export default async function AdminClientsPage() {
  await requireAdmin()
  const builders = await (await getStore()).builders.all()
  return (
    <div className="space-y-4">
      <DemoBanner mock={isMock()} />
      <Heading
        kicker="Admin"
        title="Client settings"
        text="Set each builder's break rule. Auto 30 min is pre-filled on long shifts and is never deducted if the worker worked through and the supervisor signed."
      />
      <ClientSettingsAdmin
        builders={builders.map((builder) => ({
          id: builder.id,
          name: builder.name,
          breakRule: builder.breakRule === "auto30at8" ? "auto30at8" : "none",
          billFares: Boolean(builder.billFares),
        }))}
      />
    </div>
  )
}

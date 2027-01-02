import type { Metadata } from "next"
import { BuilderLoginForm } from "@/components/portal/BuilderLoginForm"
import { DemoBanner } from "@/components/portal/ui"
import { isMock } from "@/lib/portal/config"
import { readActor } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"
import { redirect } from "next/navigation"

export const metadata: Metadata = { title: "Builder login" }

export default async function BuilderLoginPage() {
  const current = await readActor()
  if (current?.kind === "builder") redirect("/portal/builder")
  if (current?.kind === "person") redirect(current.worker.role === "admin" ? "/portal/admin" : "/portal")
  const mock = isMock()
  const store = mock ? await getStore() : null
  const builders = store ? await store.builders.all() : []
  const demos = store
    ? (await store.builderAccounts.all())
        .filter((account) => account.status === "Active")
        .map((account) => ({
          name: account.name,
          email: account.email,
          hint: builders.find((builder) => builder.id === account.builderId)?.name || "Builder",
        }))
    : []
  return (
    <div className="space-y-4">
      <DemoBanner mock={mock} />
      <BuilderLoginForm mock={mock} demos={demos} />
      <p className="text-sm">
        Worker or admin?{" "}
        <a className="inline-flex min-h-11 items-center font-semibold text-teal-600 underline" href="/portal/login">
          Use the worker login
        </a>
      </p>
    </div>
  )
}

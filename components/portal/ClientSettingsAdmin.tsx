"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"

type ClientRow = {
  id: string
  name: string
  breakRule: "none" | "auto30at8"
  billFares: boolean
}

export function ClientSettingsAdmin({ builders }: { builders: ClientRow[] }) {
  const router = useRouter()
  const [error, setError] = useState("")
  const [saved, setSaved] = useState("")
  const [pending, start] = useTransition()

  return (
    <ul className="space-y-3" data-testid="client-settings">
      {builders.map((builder) => (
        <li key={builder.id} className="portal-panel space-y-3">
          <p className="text-sm font-semibold">{builder.name}</p>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault()
              const data = new FormData(event.currentTarget)
              start(async () => {
                setError("")
                setSaved("")
                const response = await fetch("/api/portal/admin/clients", {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: JSON.stringify({
                    id: builder.id,
                    breakRule: String(data.get("breakRule") || "none"),
                    billFares: data.get("billFares") === "on",
                  }),
                })
                const payload = (await response.json().catch(() => null)) as { error?: string } | null
                if (!response.ok) {
                  setError(payload?.error || "Could not save.")
                  return
                }
                setSaved("Saved for " + builder.name + ".")
                router.refresh()
              })
            }}
          >
            <fieldset>
              <legend className="text-sm font-semibold">Break setting</legend>
              <label className="mt-2 flex min-h-12 items-center gap-3 text-sm font-semibold">
                <input type="radio" name="breakRule" value="none" defaultChecked={builder.breakRule !== "auto30at8"} />
                Only when a break is recorded
              </label>
              <label className="mt-2 flex min-h-12 items-center gap-3 text-sm font-semibold">
                <input type="radio" name="breakRule" value="auto30at8" defaultChecked={builder.breakRule === "auto30at8"} />
                30 min break on 8h+ shifts
              </label>
            </fieldset>
            <label className="flex min-h-12 items-center gap-3 text-sm font-semibold">
              <input type="checkbox" name="billFares" defaultChecked={builder.billFares} />
              Bill daily fares as a separate invoice line
            </label>
            <button className="pill pill-line-dark w-full" disabled={pending}>
              {pending ? "Saving…" : "Save client settings"}
            </button>
          </form>
        </li>
      ))}
      {saved ? (
        <p role="status" className="text-sm font-semibold text-teal-600">
          {saved}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
          {error}
        </p>
      ) : null}
      {!builders.length ? <p className="text-sm">No builders yet. Add a builder before setting a break rule.</p> : null}
    </ul>
  )
}

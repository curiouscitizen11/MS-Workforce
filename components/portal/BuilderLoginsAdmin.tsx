"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { createBuilderLoginAction, setBuilderLoginStatusAction } from "@/app/portal/actions"
import { Field } from "@/components/portal/ui"
import { formatSydneyDateTime } from "@/lib/portal/dates"

type LoginRow = {
  id: string
  builderId: string
  builderName: string
  name: string
  email: string
  status: "Active" | "Disabled"
  createdAt: string
}

export function BuilderLoginsAdmin({
  builders,
  logins,
}: {
  builders: { id: string; name: string }[]
  logins: LoginRow[]
}) {
  const router = useRouter()
  const [builderId, setBuilderId] = useState(builders[0]?.id || "")
  const [name, setName] = useState("")
  const [email, setEmail] = useState("")
  const [error, setError] = useState("")
  const [pending, start] = useTransition()

  return (
    <div className="space-y-4">
      <form
        className="portal-panel space-y-3"
        onSubmit={(event) => {
          event.preventDefault()
          setError("")
          start(async () => {
            const result = await createBuilderLoginAction({ builderId, name, email })
            if (!result.ok) {
              setError(result.error)
              return
            }
            setName("")
            setEmail("")
            router.refresh()
          })
        }}
      >
        <p className="text-sm font-semibold">Create a builder login</p>
        <label className="block" htmlFor="builder-login-builder">
          <span className="text-small font-medium">Builder</span>
          <select
            id="builder-login-builder"
            className="portal-field mt-2 w-full px-3 outline-none"
            value={builderId}
            onChange={(event) => setBuilderId(event.target.value)}
          >
            {builders.map((builder) => (
              <option key={builder.id} value={builder.id}>
                {builder.name}
              </option>
            ))}
          </select>
        </label>
        <Field label="Contact name" name="builder-contact-name" value={name} onChange={(event) => setName(event.target.value)} />
        <Field
          label="Contact email"
          name="builder-contact-email"
          type="text"
          inputMode="email"
          autoComplete="off"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        {error ? (
          <p role="alert" className="text-sm font-semibold text-[#B91C1C]">
            {error}
          </p>
        ) : null}
        <button className="pill pill-teal w-full" type="submit" disabled={pending || !builders.length}>
          {pending ? "Saving…" : "Create login"}
        </button>
      </form>
      <section className="space-y-2">
        <h2 className="text-base font-semibold">Current logins</h2>
        {logins.length ? (
          <ul className="space-y-2">
            {logins.map((login) => (
              <li key={login.id} className="portal-panel space-y-2">
                <p className="text-sm font-semibold">{login.name}</p>
                <p className="text-sm text-navy/70">{login.email}</p>
                <p className="text-sm">{login.builderName}</p>
                <p className="text-xs text-navy/70">
                  {login.status} · created {formatSydneyDateTime(login.createdAt)}
                </p>
                <button
                  type="button"
                  className={login.status === "Active" ? "pill pill-line w-full" : "pill pill-teal w-full"}
                  disabled={pending}
                  onClick={() => {
                    setError("")
                    start(async () => {
                      const result = await setBuilderLoginStatusAction({
                        accountId: login.id,
                        status: login.status === "Active" ? "Disabled" : "Active",
                      })
                      if (!result.ok) {
                        setError(result.error)
                        return
                      }
                      router.refresh()
                    })
                  }}
                >
                  {login.status === "Active" ? "Turn off this login" : "Turn this login back on"}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-navy/70">No builder logins yet.</p>
        )}
      </section>
    </div>
  )
}

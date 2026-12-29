"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { saveAdminBuilder, saveAdminPlacement, saveAdminRateCard } from "@/app/portal/actions"
import { fieldClass } from "@/components/portal/ui"
import { formatAuDate } from "@/lib/portal/dates"
import type { Builder, Placement, RateCard, Worker } from "@/lib/portal/types"

function DateField({
  id,
  name,
  label,
  required,
}: {
  id: string
  name: string
  label: string
  required?: boolean
}) {
  const [value, setValue] = useState("")
  return (
    <label className="block text-sm font-semibold" htmlFor={id}>
      {label}
      <input
        id={id}
        name={name}
        type="date"
        className={fieldClass}
        required={required}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <span className="mt-1 block text-xs font-normal text-navy/70">
        {value ? formatAuDate(value) : "Day, month and year"}
      </span>
    </label>
  )
}

export function RateCardsAdmin({
  builders,
  placements,
  rateCards,
  workers,
}: {
  builders: Builder[]
  placements: Placement[]
  rateCards: RateCard[]
  workers: Pick<Worker, "id" | "name">[]
}) {
  const router = useRouter()
  const [error, setError] = useState("")
  const [pending, start] = useTransition()

  function run(task: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError("")
    start(async () => {
      const result = await task()
      if (!result.ok) setError(result.error)
      else router.refresh()
    })
  }

  return (
    <div className="space-y-4">
      {error ? (
        <p role="alert" className="rounded-2xl border border-[#B91C1C] px-3 py-3 text-sm font-semibold text-[#B91C1C]">
          {error}
        </p>
      ) : null}

      <section className="portal-panel space-y-3">
        <h2 className="text-sm font-semibold">Builders</h2>
        <ul className="space-y-2">
          {builders.map((builder) => (
            <li key={builder.id} className="rounded-2xl border border-navy/10 px-3 py-3 text-sm">
              <p className="font-semibold">{builder.name}</p>
              {builder.notes ? <p className="text-navy/70">{builder.notes}</p> : null}
            </li>
          ))}
        </ul>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            run(() => saveAdminBuilder({ name: String(data.get("name") || ""), notes: String(data.get("notes") || "") }))
          }}
        >
          <label className="block text-sm font-semibold" htmlFor="builder-name">
            Builder name
            <input id="builder-name" name="name" className={fieldClass} required />
          </label>
          <label className="block text-sm font-semibold" htmlFor="builder-notes">
            Notes
            <input id="builder-notes" name="notes" className={fieldClass} />
          </label>
          <button className="pill pill-line-dark w-full" disabled={pending}>
            Save builder
          </button>
        </form>
      </section>

      <section className="portal-panel space-y-3">
        <h2 className="text-sm font-semibold">Placements</h2>
        <ul className="space-y-2">
          {placements.map((placement) => {
            const builder = builders.find((row) => row.id === placement.builderId)
            return (
              <li key={placement.id} className="rounded-2xl border border-navy/10 px-3 py-3 text-sm">
                <p className="font-semibold">{placement.placementRef}</p>
                <p className="text-navy/70">
                  {builder?.name || "Builder missing"} · {placement.role}
                  {placement.suburb ? " · " + placement.suburb : ""}
                </p>
                {placement.rateToWorkerText || placement.rateToClientText ? (
                  <p className="text-navy/70">
                    Free text kept: {placement.rateToWorkerText || "—"} / {placement.rateToClientText || "—"}
                  </p>
                ) : null}
              </li>
            )
          })}
        </ul>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            run(() =>
              saveAdminPlacement({
                placementRef: String(data.get("placementRef") || ""),
                builderId: String(data.get("builderId") || ""),
                role: String(data.get("role") || ""),
                siteName: String(data.get("siteName") || ""),
                suburb: String(data.get("suburb") || ""),
                rateToClientText: String(data.get("rateToClientText") || ""),
                rateToWorkerText: String(data.get("rateToWorkerText") || ""),
              }),
            )
          }}
        >
          <label className="block text-sm font-semibold" htmlFor="placement-ref">
            Placement ID
            <input id="placement-ref" name="placementRef" className={fieldClass} placeholder="P-2026-020" required />
          </label>
          <label className="block text-sm font-semibold" htmlFor="placement-builder">
            Builder
            <select id="placement-builder" name="builderId" className={fieldClass} required>
              <option value="">Choose a builder</option>
              {builders.map((builder) => (
                <option key={builder.id} value={builder.id}>
                  {builder.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold" htmlFor="placement-role">
            Role
            <input id="placement-role" name="role" className={fieldClass} defaultValue="Labourer" required />
          </label>
          <label className="block text-sm font-semibold" htmlFor="placement-site">
            Site name
            <input id="placement-site" name="siteName" className={fieldClass} />
          </label>
          <label className="block text-sm font-semibold" htmlFor="placement-suburb">
            Suburb
            <input id="placement-suburb" name="suburb" className={fieldClass} />
          </label>
          <label className="block text-sm font-semibold" htmlFor="placement-client-text">
            Rate to client (free text, kept as-is)
            <input id="placement-client-text" name="rateToClientText" className={fieldClass} />
          </label>
          <label className="block text-sm font-semibold" htmlFor="placement-worker-text">
            Rate to worker (free text, kept as-is)
            <input id="placement-worker-text" name="rateToWorkerText" className={fieldClass} />
          </label>
          <button className="pill pill-line-dark w-full" disabled={pending}>
            Save placement
          </button>
        </form>
      </section>

      <section className="portal-panel space-y-3">
        <h2 className="text-sm font-semibold">Rate cards</h2>
        <p className="text-sm text-navy/70">Placement override wins, then the client default for that role, then the role or worker default. The rate in force on the work date is used.</p>
        <ul className="space-y-2">
          {rateCards.map((card) => (
            <li key={card.id} className="rounded-2xl border border-navy/10 px-3 py-3 text-sm">
              <p className="font-semibold">
                {card.level} · {card.role}
              </p>
              <p className="text-navy/70">
                Pay ${card.payRate.toFixed(2)} · Charge ${card.chargeRate.toFixed(2)}
                {card.faresApplicable ? " · Fares apply" : " · No fares"}
              </p>
              <p className="text-navy/70">
                From {formatAuDate(card.startDate)}
                {card.endDate ? " to " + formatAuDate(card.endDate) : ""}
                {card.agreedOn ? " · Agreed " + formatAuDate(card.agreedOn) : ""}
                {card.placementRef ? " · " + card.placementRef : ""}
              </p>
            </li>
          ))}
        </ul>
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            const data = new FormData(event.currentTarget)
            run(() =>
              saveAdminRateCard({
                level: String(data.get("level") || ""),
                role: String(data.get("role") || ""),
                payRate: String(data.get("payRate") || ""),
                chargeRate: String(data.get("chargeRate") || ""),
                faresApplicable: data.get("faresApplicable") === "on",
                dailyFares: String(data.get("dailyFares") || ""),
                saturdayChargeRate: String(data.get("saturdayChargeRate") || ""),
                sundayChargeRate: String(data.get("sundayChargeRate") || ""),
                publicHolidayChargeRate: String(data.get("publicHolidayChargeRate") || ""),
                overtimeChargeRate: String(data.get("overtimeChargeRate") || ""),
                startDate: String(data.get("startDate") || ""),
                endDate: String(data.get("endDate") || ""),
                placementId: String(data.get("placementId") || ""),
                builderId: String(data.get("builderId") || ""),
                workerId: String(data.get("workerId") || ""),
                agreedBy: String(data.get("agreedBy") || ""),
                agreedOn: String(data.get("agreedOn") || ""),
              }),
            )
          }}
        >
          <label className="block text-sm font-semibold" htmlFor="rate-level">
            Level
            <select id="rate-level" name="level" className={fieldClass} defaultValue="role-worker">
              <option value="placement">Placement override</option>
              <option value="client">Client default</option>
              <option value="role-worker">Role or worker default</option>
            </select>
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-role">
            Role
            <input id="rate-role" name="role" className={fieldClass} defaultValue="Labourer" required />
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-placement">
            Placement
            <select id="rate-placement" name="placementId" className={fieldClass}>
              <option value="">None</option>
              {placements.map((placement) => (
                <option key={placement.id} value={placement.id}>
                  {placement.placementRef}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-builder">
            Builder
            <select id="rate-builder" name="builderId" className={fieldClass}>
              <option value="">None</option>
              {builders.map((builder) => (
                <option key={builder.id} value={builder.id}>
                  {builder.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-worker">
            Worker
            <select id="rate-worker" name="workerId" className={fieldClass}>
              <option value="">Any worker in this role</option>
              {workers.map((worker) => (
                <option key={worker.id} value={worker.id}>
                  {worker.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-pay">
            Pay rate ($/hr)
            <input id="rate-pay" name="payRate" className={fieldClass} inputMode="decimal" required />
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-charge">
            Charge rate ($/hr)
            <input id="rate-charge" name="chargeRate" className={fieldClass} inputMode="decimal" required />
          </label>
          <label className="flex min-h-12 items-center gap-3 text-sm font-semibold">
            <input type="checkbox" name="faresApplicable" defaultChecked />
            Fares apply
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-fares">
            Daily fares ($)
            <input id="rate-fares" name="dailyFares" className={fieldClass} inputMode="decimal" />
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-sat">
            Saturday charge rate (optional)
            <input id="rate-sat" name="saturdayChargeRate" className={fieldClass} inputMode="decimal" />
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-sun">
            Sunday charge rate (optional)
            <input id="rate-sun" name="sundayChargeRate" className={fieldClass} inputMode="decimal" />
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-ph">
            Public holiday charge rate (optional)
            <input id="rate-ph" name="publicHolidayChargeRate" className={fieldClass} inputMode="decimal" />
          </label>
          <label className="block text-sm font-semibold" htmlFor="rate-ot">
            Overtime charge rate (optional)
            <input id="rate-ot" name="overtimeChargeRate" className={fieldClass} inputMode="decimal" />
          </label>
          <DateField id="rate-start" name="startDate" label="Start date" required />
          <DateField id="rate-end" name="endDate" label="End date" />
          <label className="block text-sm font-semibold" htmlFor="rate-agreed-by">
            Agreed by
            <input id="rate-agreed-by" name="agreedBy" className={fieldClass} />
          </label>
          <DateField id="rate-agreed-on" name="agreedOn" label="Agreed on" />
          <button className="pill pill-teal w-full" disabled={pending}>
            Save rate card
          </button>
        </form>
      </section>
    </div>
  )
}

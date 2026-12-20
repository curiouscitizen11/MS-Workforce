"use client"

import { useMemo, useState } from "react"
import {
  calculateChargeRate,
  formatMoney,
  formatPercent,
  inputsFromConfig,
  reverseChargeRate,
  type AdminRateConfig,
  type RateCalculatorInput,
} from "@/lib/portal/rate-calculator"

function numberValue(raw: string) {
  if (raw.trim() === "") return 0
  const value = Number(raw)
  return Number.isFinite(value) ? value : 0
}

function quotedAmount(raw: string) {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : null
}

function Field({
  id,
  label,
  value,
  onChange,
  hint,
}: {
  id: string
  label: string
  value: number
  onChange: (value: number) => void
  hint?: string
}) {
  return (
    <label className="block" htmlFor={id}>
      <span className="text-small font-medium">{label}</span>
      <input
        id={id}
        className="portal-field mt-2 w-full px-3 outline-none ring-teal focus:border-teal focus:ring-2"
        inputMode="decimal"
        value={String(value)}
        onChange={(event) => onChange(numberValue(event.target.value))}
      />
      {hint ? <span className="mt-1 block text-xs text-navy/70">{hint}</span> : null}
    </label>
  )
}

export function RateCalculator({ config }: { config: AdminRateConfig }) {
  const firstRole = config.roles[0]
  const [roleId, setRoleId] = useState(firstRole.id)
  const [input, setInput] = useState<RateCalculatorInput>(() => inputsFromConfig(config, firstRole.id))
  const [quoted, setQuoted] = useState("")
  const role = config.roles.find((entry) => entry.id === roleId) || firstRole
  const result = useMemo(() => calculateChargeRate(input), [input])
  const quotedValue = quotedAmount(quoted)
  const reverse = quotedValue === null ? null : reverseChargeRate(result.trueCost, quotedValue, input.hoursPerWeek)

  function patch(next: Partial<RateCalculatorInput>) {
    setInput((current) => ({ ...current, ...next }))
  }

  function chooseRole(id: string) {
    const chosen = config.roles.find((entry) => entry.id === id) || firstRole
    setRoleId(chosen.id)
    setInput((current) => ({
      ...current,
      payRate: chosen.payRate,
      workersCompPercent: chosen.workersCompPercent,
      dailyFares: chosen.dailyFares ?? config.dailyFares,
    }))
  }

  function reset() {
    setInput(inputsFromConfig(config, roleId))
    setQuoted("")
  }

  return (
    <div className="space-y-4">
      <section className="portal-panel space-y-3">
        <h2 className="text-sm font-semibold">Role</h2>
        <div className="flex flex-col gap-2">
          {config.roles.map((entry) => {
            const selected = entry.id === role.id
            return (
              <button
                key={entry.id}
                type="button"
                className={"portal-yn flex min-h-12 w-full items-center justify-center px-4 text-sm font-semibold " + (selected ? "portal-yn-on" : "")}
                aria-pressed={selected}
                onClick={() => chooseRole(entry.id)}
              >
                {entry.name}
              </button>
            )
          })}
        </div>
        {role.notes ? <p className="text-sm text-navy/70">{role.notes}</p> : null}
      </section>

      <section className="portal-panel space-y-3" aria-live="polite">
        <h2 className="text-sm font-semibold">What to charge</h2>
        <dl className="space-y-2 text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <dt>True cost /hr</dt>
            <dd className="font-semibold">{formatMoney(result.trueCost)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt>Charge rate /hr (ex-GST)</dt>
            <dd className="font-semibold">{formatMoney(result.chargeExGst)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt>Charge rate /hr (incl. GST)</dt>
            <dd className="font-semibold">{formatMoney(result.chargeInclGst)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt>Profit /hr</dt>
            <dd className="font-semibold">{formatMoney(result.profitPerHour)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt>Profit /week</dt>
            <dd className="font-semibold">{formatMoney(result.profitPerWeek)}</dd>
          </div>
        </dl>
        <p className="text-xs text-navy/70">Charge rate = true cost ÷ (1 − margin). GST is added on top of the ex-GST charge.</p>
        {result.chargeExGst === null ? (
          <p className="text-sm" role="status">
            Enter a margin under 100% to work out a charge rate.
          </p>
        ) : null}
      </section>

      <section className="portal-panel space-y-3">
        <h2 className="text-sm font-semibold">Target margin</h2>
        <div className="flex flex-wrap gap-2">
          {config.marginPresets.map((preset) => {
            const selected = input.targetMarginPercent === preset
            return (
              <button
                key={preset}
                type="button"
                className={"portal-yn " + (selected ? "portal-yn-on" : "")}
                aria-pressed={selected}
                onClick={() => patch({ targetMarginPercent: preset })}
              >
                {preset}%
              </button>
            )
          })}
        </div>
        <Field
          id="target-margin"
          label="Custom margin %"
          value={input.targetMarginPercent}
          onChange={(targetMarginPercent) => patch({ targetMarginPercent })}
          hint="The share of the charge left after every cost."
        />
      </section>

      <section className="portal-panel space-y-4">
        <h2 className="text-sm font-semibold">Costs you can change</h2>
        <Field id="pay-rate" label="Worker hourly pay ($/hr)" value={input.payRate} onChange={(payRate) => patch({ payRate })} />
        <Field
          id="daily-fares"
          label="Daily fares / travel allowance ($/day)"
          value={input.dailyFares}
          onChange={(dailyFares) => patch({ dailyFares })}
        />
        <Field id="days-per-week" label="Days per week" value={input.daysPerWeek} onChange={(daysPerWeek) => patch({ daysPerWeek })} />
        <Field id="hours-per-week" label="Hours per week" value={input.hoursPerWeek} onChange={(hoursPerWeek) => patch({ hoursPerWeek })} />
        <Field id="super-percent" label="Super %" value={input.superPercent} onChange={(superPercent) => patch({ superPercent })} />
        <Field
          id="workers-comp"
          label="Workers compensation %"
          value={input.workersCompPercent}
          onChange={(workersCompPercent) => patch({ workersCompPercent })}
        />
        <Field
          id="public-liability"
          label="Public liability annual cost ($)"
          value={input.publicLiabilityAnnual}
          onChange={(publicLiabilityAnnual) => patch({ publicLiabilityAnnual })}
        />
        <Field
          id="billable-hours"
          label="Annual billable hours"
          value={input.annualBillableHours}
          onChange={(annualBillableHours) => patch({ annualBillableHours })}
        />
        <Field
          id="payroll-software"
          label="Payroll software monthly cost ($)"
          value={input.payrollSoftwareMonthly}
          onChange={(payrollSoftwareMonthly) => patch({ payrollSoftwareMonthly })}
        />
        <Field
          id="variable-admin"
          label="Variable admin ($/hr)"
          value={input.variableAdminPerHour}
          onChange={(variableAdminPerHour) => patch({ variableAdminPerHour })}
        />
        <Field
          id="fixed-overheads"
          label="Other fixed overheads ($/month)"
          value={input.otherFixedOverheadsMonthly}
          onChange={(otherFixedOverheadsMonthly) => patch({ otherFixedOverheadsMonthly })}
        />
        <div className="flex flex-col gap-2">
          <p className="text-small font-medium">Fixed overheads</p>
          <button
            type="button"
            className={"portal-yn w-full " + (input.includeFixedOverheads ? "portal-yn-on" : "")}
            aria-pressed={input.includeFixedOverheads}
            onClick={() => patch({ includeFixedOverheads: !input.includeFixedOverheads })}
          >
            {input.includeFixedOverheads ? "Included in the true cost" : "Left out — bare direct cost"}
          </button>
        </div>
        <Field
          id="finance-rate"
          label="Payment-terms financing rate (% a year)"
          value={input.financingAnnualRatePercent}
          onChange={(financingAnnualRatePercent) => patch({ financingAnnualRatePercent })}
        />
        <Field
          id="payment-days"
          label="Days waiting to be paid"
          value={input.paymentTermsDays}
          onChange={(paymentTermsDays) => patch({ paymentTermsDays })}
        />
        <Field id="gst-percent" label="GST %" value={input.gstPercent} onChange={(gstPercent) => patch({ gstPercent })} />
      </section>

      <section className="portal-panel space-y-3">
        <h2 className="text-sm font-semibold">What if I quote $X/hr?</h2>
        <label className="block" htmlFor="quoted-charge">
          <span className="text-small font-medium">Candidate charge rate ($/hr, ex-GST)</span>
          <input
            id="quoted-charge"
            className="portal-field mt-2 w-full px-3 outline-none ring-teal focus:border-teal focus:ring-2"
            inputMode="decimal"
            value={quoted}
            onChange={(event) => setQuoted(event.target.value)}
          />
        </label>
        {quoted.trim() !== "" && quotedValue === null ? (
          <p className="text-sm" role="status">
            Enter a dollar amount, for example 50.
          </p>
        ) : reverse ? (
          <dl className="space-y-2 text-sm">
            <div className="flex items-baseline justify-between gap-3">
              <dt>Margin at this quote</dt>
              <dd className="font-semibold">{formatPercent(reverse.marginPercent)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt>Profit /hr</dt>
              <dd className="font-semibold">{formatMoney(reverse.profitPerHour)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt>Profit /week</dt>
              <dd className="font-semibold">{formatMoney(reverse.profitPerWeek)}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-sm text-navy/70">Type a quote to see the margin and profit it would leave.</p>
        )}
      </section>

      <section className="portal-panel space-y-3">
        <h2 className="text-sm font-semibold">Cost breakdown</h2>
        <ul className="space-y-3">
          {result.lines.map((line) => (
            <li key={line.id} className="border-t border-navy/10 pt-3 first:border-t-0 first:pt-0">
              <p className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold">{line.label}</span>
                <span>{formatMoney(line.perHour)}/hr</span>
              </p>
              <p className="mt-1 text-xs text-navy/70">{line.description}</p>
            </li>
          ))}
        </ul>
        <p className="flex items-baseline justify-between gap-3 text-sm font-semibold">
          <span>True cost</span>
          <span>{formatMoney(result.trueCost)}/hr</span>
        </p>
      </section>

      <button type="button" className="pill pill-line-dark w-full" onClick={reset}>
        Reset to defaults
      </button>
    </div>
  )
}

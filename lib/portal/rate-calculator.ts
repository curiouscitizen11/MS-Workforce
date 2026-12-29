/**
 * Charge-rate calculator math and the ADMIN_RATE_CONFIG_JSON schema.
 *
 * Live pay rates, insurance rates, overheads, margins and profit figures must
 * never be committed to this public repository. Paste the live JSON into the
 * private hosting setting ADMIN_RATE_CONFIG_JSON. The example below uses
 * generic rounded figures only.
 *
 * Example ADMIN_RATE_CONFIG_JSON (generic figures, not live company rates):
 * {
 *   "gstPercent": 10,
 *   "targetMarginPercent": 20,
 *   "marginPresets": [15, 20, 25],
 *   "daysPerWeek": 5,
 *   "hoursPerWeek": 38,
 *   "superPercent": 10,
 *   "dailyFares": 20,
 *   "publicLiabilityAnnual": 1000,
 *   "annualBillableHours": 2000,
 *   "payrollSoftwareMonthly": 50,
 *   "variableAdminPerHour": 1,
 *   "otherFixedOverheadsMonthly": 200,
 *   "includeFixedOverheads": true,
 *   "financingAnnualRatePercent": 10,
 *   "paymentTermsDays": 14,
 *   "roles": [
 *     {
 *       "id": "example-labourer",
 *       "name": "Example labourer",
 *       "payRate": 30,
 *       "workersCompPercent": 5,
 *       "notes": "Example labourer. Replace these figures in hosting settings."
 *     },
 *     {
 *       "id": "example-trades-assistant",
 *       "name": "Example trades assistant",
 *       "payRate": 32,
 *       "workersCompPercent": 5,
 *       "notes": "Example trades assistant. Replace these figures in hosting settings."
 *     }
 *   ]
 * }
 *
 * Charge rate (ex-GST) = true cost / (1 - margin).
 * Super is applied to hourly pay plus the hourly fares allowance.
 * Workers compensation is applied to hourly pay plus fares plus super.
 * Monthly and annual costs are spread across annual billable hours.
 * Financing is the cost of waiting to be paid, applied to cash costs already laid out.
 */

export const EXAMPLE_RATE_BANNER =
  "Example data — set ADMIN_RATE_CONFIG_JSON in hosting settings to load your live rates."

export type AdminRateRole = {
  id: string
  name: string
  payRate: number
  workersCompPercent: number
  notes?: string
  dailyFares?: number
}

export type AdminRateConfig = {
  gstPercent: number
  targetMarginPercent: number
  marginPresets: number[]
  daysPerWeek: number
  hoursPerWeek: number
  superPercent: number
  dailyFares: number
  publicLiabilityAnnual: number
  annualBillableHours: number
  payrollSoftwareMonthly: number
  variableAdminPerHour: number
  otherFixedOverheadsMonthly: number
  includeFixedOverheads: boolean
  financingAnnualRatePercent: number
  paymentTermsDays: number
  roles: AdminRateRole[]
}

export type RateCalculatorInput = {
  payRate: number
  dailyFares: number
  daysPerWeek: number
  hoursPerWeek: number
  superPercent: number
  workersCompPercent: number
  publicLiabilityAnnual: number
  annualBillableHours: number
  payrollSoftwareMonthly: number
  variableAdminPerHour: number
  otherFixedOverheadsMonthly: number
  includeFixedOverheads: boolean
  financingAnnualRatePercent: number
  paymentTermsDays: number
  targetMarginPercent: number
  gstPercent: number
}

export type CostLine = {
  id: string
  label: string
  perHour: number
  description: string
}

export type RateCalculatorResult = {
  lines: CostLine[]
  trueCost: number
  chargeExGst: number | null
  chargeInclGst: number | null
  profitPerHour: number | null
  profitPerWeek: number | null
  hoursPerWeek: number
}

export type ReverseRateResult = {
  quotedCharge: number
  marginPercent: number | null
  profitPerHour: number
  profitPerWeek: number
}

export type ParsedRateConfig = { ok: true; config: AdminRateConfig } | { ok: false; error: string }

export const EXAMPLE_RATE_CONFIG: AdminRateConfig = {
  gstPercent: 10,
  targetMarginPercent: 20,
  marginPresets: [15, 20, 25],
  daysPerWeek: 5,
  hoursPerWeek: 38,
  superPercent: 10,
  dailyFares: 20,
  publicLiabilityAnnual: 1000,
  annualBillableHours: 2000,
  payrollSoftwareMonthly: 50,
  variableAdminPerHour: 1,
  otherFixedOverheadsMonthly: 200,
  includeFixedOverheads: true,
  financingAnnualRatePercent: 10,
  paymentTermsDays: 14,
  roles: [
    {
      id: "example-labourer",
      name: "Example labourer",
      payRate: 30,
      workersCompPercent: 5,
      notes: "Example labourer. Replace these figures in hosting settings.",
    },
    {
      id: "example-trades-assistant",
      name: "Example trades assistant",
      payRate: 32,
      workersCompPercent: 5,
      notes: "Example trades assistant. Replace these figures in hosting settings.",
    },
  ],
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null
}

function nonNegative(value: unknown, label: string): number | string {
  const number = finiteNumber(value)
  if (number === null) return label + " must be a number"
  if (number < 0) return label + " cannot be negative"
  return number
}

function positive(value: unknown, label: string): number | string {
  const number = nonNegative(value, label)
  if (typeof number === "string") return number
  if (number <= 0) return label + " must be greater than zero"
  return number
}

function percentBelowHundred(value: unknown, label: string): number | string {
  const number = nonNegative(value, label)
  if (typeof number === "string") return number
  if (number >= 100) return label + " must be under 100"
  return number
}

function text(value: unknown, label: string): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function parseRole(value: unknown, index: number): AdminRateRole | string {
  if (!value || typeof value !== "object") return "roles[" + index + "] must be an object"
  const row = value as Record<string, unknown>
  const id = text(row.id, "id")
  const name = text(row.name, "name")
  if (!id) return "roles[" + index + "].id is required"
  if (!name) return "roles[" + index + "].name is required"
  const payRate = nonNegative(row.payRate, "roles[" + index + "].payRate")
  if (typeof payRate === "string") return payRate
  const workersCompPercent = nonNegative(row.workersCompPercent, "roles[" + index + "].workersCompPercent")
  if (typeof workersCompPercent === "string") return workersCompPercent
  const role: AdminRateRole = { id, name, payRate, workersCompPercent }
  if (row.notes !== undefined) {
    if (typeof row.notes !== "string") return "roles[" + index + "].notes must be text"
    if (row.notes.trim()) role.notes = row.notes.trim()
  }
  if (row.dailyFares !== undefined) {
    const dailyFares = nonNegative(row.dailyFares, "roles[" + index + "].dailyFares")
    if (typeof dailyFares === "string") return dailyFares
    role.dailyFares = dailyFares
  }
  return role
}

export function parseAdminRateConfig(raw: string): ParsedRateConfig {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, error: "invalid JSON" }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "expected a JSON object" }
  }
  const row = parsed as Record<string, unknown>
  const gstPercent = nonNegative(row.gstPercent, "gstPercent")
  if (typeof gstPercent === "string") return { ok: false, error: gstPercent }
  const targetMarginPercent = percentBelowHundred(row.targetMarginPercent, "targetMarginPercent")
  if (typeof targetMarginPercent === "string") return { ok: false, error: targetMarginPercent }
  if (!Array.isArray(row.marginPresets) || row.marginPresets.length === 0) {
    return { ok: false, error: "marginPresets must be a list of percentages" }
  }
  const marginPresets: number[] = []
  for (const preset of row.marginPresets) {
    const value = percentBelowHundred(preset, "marginPresets")
    if (typeof value === "string") return { ok: false, error: value }
    marginPresets.push(value)
  }
  const daysPerWeek = positive(row.daysPerWeek, "daysPerWeek")
  if (typeof daysPerWeek === "string") return { ok: false, error: daysPerWeek }
  const hoursPerWeek = positive(row.hoursPerWeek, "hoursPerWeek")
  if (typeof hoursPerWeek === "string") return { ok: false, error: hoursPerWeek }
  const superPercent = nonNegative(row.superPercent, "superPercent")
  if (typeof superPercent === "string") return { ok: false, error: superPercent }
  const dailyFares = nonNegative(row.dailyFares, "dailyFares")
  if (typeof dailyFares === "string") return { ok: false, error: dailyFares }
  const publicLiabilityAnnual = nonNegative(row.publicLiabilityAnnual, "publicLiabilityAnnual")
  if (typeof publicLiabilityAnnual === "string") return { ok: false, error: publicLiabilityAnnual }
  const annualBillableHours = positive(row.annualBillableHours, "annualBillableHours")
  if (typeof annualBillableHours === "string") return { ok: false, error: annualBillableHours }
  const payrollSoftwareMonthly = nonNegative(row.payrollSoftwareMonthly, "payrollSoftwareMonthly")
  if (typeof payrollSoftwareMonthly === "string") return { ok: false, error: payrollSoftwareMonthly }
  const variableAdminPerHour = nonNegative(row.variableAdminPerHour, "variableAdminPerHour")
  if (typeof variableAdminPerHour === "string") return { ok: false, error: variableAdminPerHour }
  const otherFixedOverheadsMonthly = nonNegative(row.otherFixedOverheadsMonthly, "otherFixedOverheadsMonthly")
  if (typeof otherFixedOverheadsMonthly === "string") return { ok: false, error: otherFixedOverheadsMonthly }
  if (typeof row.includeFixedOverheads !== "boolean") {
    return { ok: false, error: "includeFixedOverheads must be true or false" }
  }
  const financingAnnualRatePercent = nonNegative(row.financingAnnualRatePercent, "financingAnnualRatePercent")
  if (typeof financingAnnualRatePercent === "string") return { ok: false, error: financingAnnualRatePercent }
  const paymentTermsDays = nonNegative(row.paymentTermsDays, "paymentTermsDays")
  if (typeof paymentTermsDays === "string") return { ok: false, error: paymentTermsDays }
  if (!Array.isArray(row.roles) || row.roles.length === 0) {
    return { ok: false, error: "roles must list at least one role" }
  }
  const roles: AdminRateRole[] = []
  const ids = new Set<string>()
  for (let index = 0; index < row.roles.length; index += 1) {
    const role = parseRole(row.roles[index], index)
    if (typeof role === "string") return { ok: false, error: role }
    if (ids.has(role.id)) return { ok: false, error: "role ids must be unique" }
    ids.add(role.id)
    roles.push(role)
  }
  return {
    ok: true,
    config: {
      gstPercent,
      targetMarginPercent,
      marginPresets,
      daysPerWeek,
      hoursPerWeek,
      superPercent,
      dailyFares,
      publicLiabilityAnnual,
      annualBillableHours,
      payrollSoftwareMonthly,
      variableAdminPerHour,
      otherFixedOverheadsMonthly,
      includeFixedOverheads: row.includeFixedOverheads,
      financingAnnualRatePercent,
      paymentTermsDays,
      roles,
    },
  }
}

export function inspectAdminRateConfig(raw: string): { present: boolean; ok: boolean; detail: string } {
  const value = raw.trim()
  if (!value) return { present: false, ok: true, detail: "optional, using example data" }
  const parsed = parseAdminRateConfig(value)
  if (!parsed.ok) return { present: true, ok: false, detail: parsed.error === "invalid JSON" ? "invalid JSON" : "not valid calculator JSON" }
  return { present: true, ok: true, detail: "set" }
}

function safe(value: number) {
  return Number.isFinite(value) ? value : 0
}

function perHourFromAnnual(annual: number, hours: number) {
  if (!(hours > 0)) return 0
  return safe(annual) / hours
}

export function inputsFromConfig(config: AdminRateConfig, roleId?: string): RateCalculatorInput {
  const role = config.roles.find((entry) => entry.id === roleId) || config.roles[0]
  return {
    payRate: role.payRate,
    dailyFares: role.dailyFares ?? config.dailyFares,
    daysPerWeek: config.daysPerWeek,
    hoursPerWeek: config.hoursPerWeek,
    superPercent: config.superPercent,
    workersCompPercent: role.workersCompPercent,
    publicLiabilityAnnual: config.publicLiabilityAnnual,
    annualBillableHours: config.annualBillableHours,
    payrollSoftwareMonthly: config.payrollSoftwareMonthly,
    variableAdminPerHour: config.variableAdminPerHour,
    otherFixedOverheadsMonthly: config.otherFixedOverheadsMonthly,
    includeFixedOverheads: config.includeFixedOverheads,
    financingAnnualRatePercent: config.financingAnnualRatePercent,
    paymentTermsDays: config.paymentTermsDays,
    targetMarginPercent: config.targetMarginPercent,
    gstPercent: config.gstPercent,
  }
}

export function calculateChargeRate(input: RateCalculatorInput): RateCalculatorResult {
  const hoursPerWeek = safe(input.hoursPerWeek)
  const daysPerWeek = safe(input.daysPerWeek)
  const payRate = safe(input.payRate)
  const faresPerHour = hoursPerWeek > 0 ? (safe(input.dailyFares) * daysPerWeek) / hoursPerWeek : 0
  const superPerHour = (safe(input.superPercent) / 100) * (payRate + faresPerHour)
  const workersCompPerHour = (safe(input.workersCompPercent) / 100) * (payRate + faresPerHour + superPerHour)
  const liabilityPerHour = perHourFromAnnual(safe(input.publicLiabilityAnnual), safe(input.annualBillableHours))
  const payrollPerHour = perHourFromAnnual(safe(input.payrollSoftwareMonthly) * 12, safe(input.annualBillableHours))
  const adminPerHour = safe(input.variableAdminPerHour)
  const overheadsPerHour = input.includeFixedOverheads
    ? perHourFromAnnual(safe(input.otherFixedOverheadsMonthly) * 12, safe(input.annualBillableHours))
    : 0
  const cashCost =
    payRate + faresPerHour + superPerHour + workersCompPerHour + liabilityPerHour + payrollPerHour + adminPerHour + overheadsPerHour
  const financingPerHour =
    cashCost * (safe(input.financingAnnualRatePercent) / 100) * (safe(input.paymentTermsDays) / 365)
  const trueCost = cashCost + financingPerHour
  const margin = safe(input.targetMarginPercent) / 100
  const chargeExGst = margin < 1 ? trueCost / (1 - margin) : null
  const chargeInclGst = chargeExGst === null ? null : chargeExGst * (1 + safe(input.gstPercent) / 100)
  const profitPerHour = chargeExGst === null ? null : chargeExGst - trueCost
  const profitPerWeek = profitPerHour === null ? null : profitPerHour * hoursPerWeek
  const lines: CostLine[] = [
    { id: "pay", label: "Worker pay", perHour: payRate, description: "Hourly pay for this role." },
    {
      id: "fares",
      label: "Fares and travel",
      perHour: faresPerHour,
      description: "Daily fares times days per week, spread across the week's hours.",
    },
    {
      id: "super",
      label: "Super",
      perHour: superPerHour,
      description: "Super on hourly pay plus the hourly fares allowance.",
    },
    {
      id: "workers-comp",
      label: "Workers compensation",
      perHour: workersCompPerHour,
      description: "Insurance on hourly pay plus fares plus super.",
    },
    {
      id: "liability",
      label: "Public liability",
      perHour: liabilityPerHour,
      description: "Annual public liability cost spread across annual billable hours.",
    },
    {
      id: "payroll",
      label: "Payroll software",
      perHour: payrollPerHour,
      description: "Monthly payroll software cost, times 12, spread across annual billable hours.",
    },
    {
      id: "admin",
      label: "Variable admin",
      perHour: adminPerHour,
      description: "Admin cost that grows with each hour worked.",
    },
    {
      id: "overheads",
      label: "Fixed overheads",
      perHour: overheadsPerHour,
      description: input.includeFixedOverheads
        ? "Monthly fixed overheads, times 12, spread across annual billable hours."
        : "Left out so you can compare the bare direct cost.",
    },
    {
      id: "financing",
      label: "Waiting to be paid",
      perHour: financingPerHour,
      description: "Cost of paying wages before the invoice is paid.",
    },
  ]
  return { lines, trueCost, chargeExGst, chargeInclGst, profitPerHour, profitPerWeek, hoursPerWeek }
}

export function reverseChargeRate(trueCost: number, quotedCharge: number, hoursPerWeek: number): ReverseRateResult {
  const charge = safe(quotedCharge)
  const cost = safe(trueCost)
  const hours = safe(hoursPerWeek)
  const profitPerHour = charge - cost
  return {
    quotedCharge: charge,
    marginPercent: charge > 0 ? (1 - cost / charge) * 100 : null,
    profitPerHour,
    profitPerWeek: profitPerHour * hours,
  }
}

export function formatMoney(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "—"
  const sign = value < 0 ? "-" : ""
  return sign + "$" + Math.abs(value).toFixed(2)
}

export function formatPercent(value: number | null) {
  if (value === null || !Number.isFinite(value)) return "—"
  return value.toFixed(1) + "%"
}

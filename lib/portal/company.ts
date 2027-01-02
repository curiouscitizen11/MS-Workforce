/**
 * Company legal and payment details. Fill these after registration.
 * Leave a value blank to keep the placeholder. Never invent an ABN, ACN or bank account.
 * Public pages still say MS Workforce only.
 */
export const COMPANY_PLACEHOLDERS = {
  legalName: "[Company legal name - insert at registration]",
  abn: "[ABN - insert at registration]",
  acn: "[ACN - insert at registration]",
  bankName: "[Bank name - insert after registration]",
  bsb: "[BSB - insert after registration]",
  accountNumber: "[Account number - insert after registration]",
  accountName: "[Account name - insert after registration]",
} as const

export type CompanyDetails = {
  tradingName: "MS Workforce"
  legalName: string
  abn: string
  acn: string
  bankName: string
  bsb: string
  accountNumber: string
  accountName: string
}

/** Blank until Marek fills them after the company is registered. */
export const COMPANY: CompanyDetails = {
  tradingName: "MS Workforce",
  legalName: "",
  abn: "",
  acn: "",
  bankName: "",
  bsb: "",
  accountNumber: "",
  accountName: "",
}

function filled(value: string | undefined): string {
  return (value || "").trim()
}

export function companyLegalName(details: CompanyDetails = COMPANY): string {
  return filled(details.legalName)
}

export function companyAbn(details: CompanyDetails = COMPANY, env: NodeJS.ProcessEnv = process.env): string {
  return filled(env.INVOICE_ABN) || filled(details.abn)
}

export function companyAcn(details: CompanyDetails = COMPANY): string {
  return filled(details.acn)
}

export function taxInvoiceDetailsReady(details: CompanyDetails = COMPANY, env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(companyLegalName(details) && companyAbn(details, env))
}

export function taxInvoiceDetailsLabel(details: CompanyDetails = COMPANY, env: NodeJS.ProcessEnv = process.env): string {
  if (!taxInvoiceDetailsReady(details, env)) return "Tax invoice details pending registration"
  const acn = companyAcn(details)
  return companyLegalName(details) + "  ABN " + companyAbn(details, env) + (acn ? "  ACN " + acn : "")
}

export function companyPaymentReady(details: CompanyDetails = COMPANY): boolean {
  return Boolean(filled(details.bankName) && filled(details.bsb) && filled(details.accountNumber) && filled(details.accountName))
}

export function companyPaymentLines(details: CompanyDetails = COMPANY): string[] {
  if (!companyPaymentReady(details)) return ["Payment details pending registration"]
  return [
    "Account name: " + filled(details.accountName),
    "Bank: " + filled(details.bankName),
    "BSB: " + filled(details.bsb),
    "Account: " + filled(details.accountNumber),
  ]
}

export function companyPlaceholder(key: keyof typeof COMPANY_PLACEHOLDERS): string {
  return COMPANY_PLACEHOLDERS[key]
}

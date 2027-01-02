export const TICKET_TYPES = [
  "whiteCard",
  "heights",
  "asbestosA",
  "asbestosB",
  "confinedSpace",
  "firstAid",
  "driverLicence",
  "other",
] as const

export type TicketType = (typeof TICKET_TYPES)[number]

export const TICKET_LABELS: Record<TicketType, string> = {
  whiteCard: "White Card",
  heights: "Work at heights",
  asbestosA: "Asbestos Class A",
  asbestosB: "Asbestos Class B",
  confinedSpace: "Confined space",
  firstAid: "First aid",
  driverLicence: "Driver licence",
  other: "Other ticket",
}

export const TICKET_ANSWERS = ["Yes, I have it", "No", "Booked in for the course"] as const

export const WORKER_STATUSES = ["Applicant", "Onboarding", "Ready", "Inactive"] as const
export type WorkerStatus = (typeof WORKER_STATUSES)[number]

export const LABOUR_ROLES = [
  "General labourer",
  "Trade assistant",
  "Demolition / strip-out",
  "Asbestos removal (Class B)",
] as const

export const PLANT_ROLES = [
  "Excavator",
  "Skid steer / Bobcat",
  "Roller",
  "Loader",
  "Grader",
  "Telehandler",
  "Forklift",
] as const

export const DRIVER_ROLES = [
  "Water cart",
  "Heavy rigid (HR) truck",
  "Tipper / truck and dog (HC)",
] as const

export const OTHER_ROLE = "Other"

export const ROLE_GROUPS = [
  { heading: "Labour", roles: LABOUR_ROLES },
  { heading: "Plant operators", roles: PLANT_ROLES },
  { heading: "Drivers", roles: DRIVER_ROLES },
] as const

export const ROLES = [...LABOUR_ROLES, ...PLANT_ROLES, ...DRIVER_ROLES, OTHER_ROLE] as const

const LICENCE_ROLES = new Set<string>([...PLANT_ROLES, ...DRIVER_ROLES])

export function needsRoleLicence(roles: readonly string[]) {
  return roles.some((role) => LICENCE_ROLES.has(role))
}

export const TRANSPORT_OPTIONS = [
  "Own car",
  "Public transport",
  "Lift / carpool",
  "Motorbike or bicycle",
  "Other, please explain",
] as const

export const FITNESS_OPTIONS = [
  "Yes, I can safely do these tasks",
  "Yes, with some adjustments (please call me)",
  "Not sure, please call me",
] as const

export const RTW_OPTIONS = [
  "Australian citizen",
  "Permanent resident",
  "New Zealand citizen",
  "Visa holder",
  "Other, please explain",
] as const

export const EXPERIENCE_LEVELS = [
  "No construction experience yet",
  "Under 6 months",
  "6–12 months",
  "1–2 years",
  "3–5 years",
  "More than 5 years",
  "Other, please explain",
] as const

export const WORK_AREAS = [
  "Northern Beaches",
  "North Shore",
  "Sydney CBD and inner city",
  "Eastern Suburbs",
  "Inner West",
  "Hills District",
  "Parramatta and Western Sydney",
  "South West Sydney",
  "Sutherland Shire and St George",
  "Central Coast",
  "Anywhere in Greater Sydney",
  "Other, please explain",
] as const

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "Short notice OK", "Other, please explain"] as const

export const CONSTRUCTION_RECENT = ["Yes", "No", "Not sure"] as const

export const LICENCE_STATES = ["NSW", "VIC", "QLD", "SA", "WA", "TAS", "NT", "ACT", "Overseas", "Other, please explain"] as const

export const OTHER_TICKETS = [
  "Asbestos awareness",
  "Silica awareness",
  "Manual handling",
  "Forklift (LF)",
  "EWP over 11 m (WP licence)",
  "EWP under 11 m (yellow card)",
  "Telehandler",
  "Dogging (DG)",
  "Basic rigging (RB)",
  "Basic scaffolding (SB)",
  "Plant ticket (excavator, skid steer, roller)",
  "Test and tag",
  "None of these",
  "Other, please explain",
] as const

export const ALLERGY_ANSWERS = ["No", "Yes", "I'd rather tell MS Workforce by phone"] as const

export const ALLERGY_TYPES = [
  "Bee or wasp stings",
  "Other insect bites",
  "Foods (e.g. nuts, shellfish)",
  "Medicines (e.g. penicillin)",
  "Latex",
  "Plants or pollen",
  "Dust or chemicals",
  "Other, please explain",
] as const

export const ANAPHYLAXIS_ANSWERS = ["No", "Yes", "Not sure"] as const

export const EPIPEN_ANSWERS = ["No", "Yes, I always carry it", "Yes, but not always"] as const

export const MEDICAL_CONDITIONS = [
  "No",
  "Asthma",
  "Diabetes",
  "Epilepsy or seizures",
  "Heart condition",
  "Fainting or blackouts",
  "Hearing or vision condition that affects safety",
  "I'd rather tell MS Workforce by phone",
  "Other, please explain",
] as const

export const INJURY_ANSWERS = [
  "No",
  "Yes, a current injury",
  "Yes, a past injury that still affects me",
  "I'd rather tell MS Workforce by phone",
] as const

export const TASKS_AFFECTED = [
  "Lifting or carrying",
  "Bending or kneeling",
  "Ladders or heights",
  "Standing for long periods",
  "Using hand or power tools",
  "Working in heat",
  "Other, please explain",
] as const

export const MEDICATION_ANSWERS = ["No", "Yes", "I'd rather tell MS Workforce by phone"] as const

export const MEDICAL_SHARING = [
  "Yes, share it with the site supervisor and first aider",
  "Only in an emergency",
  "Other, please explain",
] as const

export const EMERGENCY_RELATIONSHIPS = [
  "Partner or spouse",
  "Parent",
  "Brother or sister",
  "Son or daughter",
  "Other relative",
  "Friend",
  "Housemate",
  "Other, please explain",
] as const

export const VEVO_METHODS = [
  "I'll email my VEVO result from the myVEVO app",
  "Show my passport on a video call",
  "Show my passport in person",
  "Other, please explain",
] as const

export const TIMESHEET_TASKS = [
  "General clean-up and rubbish",
  "Loading and unloading",
  "Carrying materials",
  "Demolition / strip-out",
  "Digging by hand",
  "Helping on concrete pours",
  "Helping a trade",
  "Setting up barriers and site protection",
  "Other, please explain",
] as const

export const SUPERVISOR_ROLES = [
  "Site supervisor",
  "Site manager",
  "Foreman / leading hand",
  "Project manager",
  "Owner / director",
  "Office / admin",
  "Other, please explain",
] as const

export const TIMESHEET_STATUSES = ["Submitted", "Approved", "Queried"] as const

export const WHITE_CARD_STATES = ["NSW", "VIC", "QLD", "SA", "WA", "TAS", "NT", "ACT"] as const

export const VEVO_RESULTS = ["Work rights OK", "Limited hours", "No work rights"] as const

export const VERIFICATION_METHODS = [
  "Sighted original",
  "Photo in portal",
  "Service NSW check",
  "Video call",
] as const

export const OFFER_STATUSES = ["Offered", "Accepted", "Declined", "Expired", "Cancelled"] as const
export type OfferStatus = (typeof OFFER_STATUSES)[number]

export type PhotoSide = "front" | "back"

export type Ticket = {
  status: string
  number?: string
  state?: string
  expiry?: string | null
  issued?: string | null
  cardNumber?: string
  note?: string
  pendingCheck?: boolean
  checkedBy?: string
  checkedAt?: string
  photosDeletedAt?: string
}

export type LicenceCheck = {
  number?: string
  cardNumber?: string
  expiry?: string | null
  issued?: string | null
  checkedBy?: string
  checkedAt?: string
  photosDeletedAt?: string
}

export type PassportRecord = {
  ciphertext: string
  country: string
  collectedAt: string
}

export type Worker = {
  id: string
  role: "worker" | "admin"
  notionPageId?: string
  name: string
  mobile: string
  email?: string
  suburb?: string
  status: WorkerStatus
  roles: string[]
  /** Optional note when a plant or driver role is chosen. Not a Notion column. */
  roleLicence?: string
  experience?: string
  whatsappOk: boolean
  privacyConsent: boolean
  dob?: string
  address?: string
  emergencyContact?: string
  emergencyPhone?: string
  rtw?: string
  rightToWork?: "Yes" | "No"
  vevoConsent?: boolean
  visaSubclass?: string
  /** Work limit text from the Notion "Visa conditions" column. Not a grant number or subclass. */
  visaConditions?: string
  /** Label from the Workers "Visa type" property. Not a grant or passport number. */
  visaType?: string
  visaExpiry?: string
  vevoResult?: string
  vevoCheckedOn?: string
  passport?: PassportRecord | null
  tickets: Record<TicketType, Ticket>
  transport?: string
  fitness?: string
  healthConsent?: boolean
  policiesAck?: boolean
  contractReceived?: string
  contractAccepted?: boolean
  termsSignedOn?: string
  onboardingSubmitted?: string
  formStatus?: string
  signaturePng?: string
  inductionPassed?: string
  inductionScore?: number
  inductionVersion?: string
  siteInductions?: { name: string; doneOn?: string }[]
  ticketsVerified?: boolean
  verifiedOn?: string
  verifiedBy?: string
  verificationMethod?: string
  imagesDeletedOn?: string
  notes?: string
  invitedAs?: string
  preferredName?: string
  postcode?: string
  emergencyRelationship?: string
  experienceLevel?: string
  workHistory?: string
  availableFrom?: string
  workAreas?: string[]
  workDays?: string[]
  vevoMethod?: string
  constructionRecent?: string
  licenceState?: string
  otherTicketsHeld?: string[]
  licenceChecks?: Record<string, LicenceCheck>
  daConsent?: boolean
  declaration?: boolean
  allergies?: string
  allergyTypes?: string[]
  anaphylaxis?: string
  epipen?: string
  medicalNotes?: string
  medicalConditions?: string[]
  injury?: string
  tasksAffected?: string[]
  safetyMedication?: string
  medicalSharing?: string
  idSighted?: boolean
  idSightedMethod?: string
  idSightedOn?: string
  inactiveOn?: string
  createdAt: string
  updatedAt: string
}

export type Offer = {
  id: string
  placementRef: string
  workerId: string
  suburb: string
  address?: string
  siteName?: string
  siteContact?: string
  sitePhone?: string
  siteEmail?: string
  shiftDate: string
  startTime: string
  expectedHours: number
  roleName: string
  rateToWorker: string
  requiredTickets: TicketType[]
  inductionMethod?: string
  inductionLink?: string
  signInMethod?: string
  highRisk?: string
  parking?: string
  bring?: string
  timesheetSigner?: string
  signerRole?: string
  usualFinish?: string
  usualBreak?: number
  remindersOff?: boolean
  status: OfferStatus
  expiresAt: string
  sentAt?: string
  respondedAt?: string
  declineReason?: string
  createdBy: string
}

export type TimesheetStatus = "Draft" | "Submitted" | "Approved" | "Queried" | "Awaiting sign-off" | "Confirmed by phone"

export const WORK_THROUGH_CHOICES = ["voluntary", "host-required"] as const
export type WorkThroughChoice = (typeof WORK_THROUGH_CHOICES)[number]

export const CLIENT_BREAK_RULES = ["none", "auto30at8"] as const
export type ClientBreakRule = (typeof CLIENT_BREAK_RULES)[number]

export type Timesheet = {
  id: string
  workerId: string
  offerId: string
  placementRef: string
  workDate: string
  start: string
  finish: string
  breakMinutes: number
  breakStart?: string
  breakNote?: string
  /** Worked through a meal break on a shift over 5 hours. Stored for audit. */
  workThrough?: WorkThroughChoice
  /** Later break start if the worker took a meal break after working through. */
  laterBreakStart?: string
  /** Client break setting at submit time. */
  clientBreakRule?: ClientBreakRule
  /** Paid crib after 2 hours of overtime. Defaults to taken. Only admin can mark it missed. */
  cribTaken?: boolean | null
  lafhaDays?: number
  vehicleKm?: number
  /** Recorded fares days. Missing means use the locked rate-card fares. */
  faresDays?: number
  totalHours: number
  tasks: string
  taskNote?: string
  incident: boolean
  incidentNote?: string
  workerNote?: string
  workerConfirmedAt?: string
  status: TimesheetStatus
  supervisorName?: string
  supervisorEmail?: string
  supervisorRole?: string
  plannedSigner?: string
  signerMismatch?: boolean
  signaturePng?: string
  signatureIp?: string
  signatureUserAgent?: string
  approvedAt?: string
  /** Short note when Marek confirms an unsigned sheet by phone. Not a new Notion column. */
  phoneConfirmNote?: string
  /** Pay-week label, Thursday to Wednesday. */
  payWeek?: string
  payDay?: string
  afterCutoff?: boolean
  corrected?: boolean
  source: "Portal" | "admin-manual"
  workerName: string
  siteName?: string
  suburb?: string
  confirmationSentAt?: string
  /** Locked at approval. Later rate-card edits must not change this. Portal database only. */
  rateSnapshot?: RateSnapshot
  /** Version 1 of the signed hours. Never overwritten by a later correction. */
  originalSigned?: TimesheetSignedVersion
  corrections?: TimesheetCorrection[]
  siteContactStatus?: SiteContactStatus
  siteContactNote?: string
  siteContactAt?: string
  /** Set when this approved line is on a draft invoice. Portal database only. */
  invoiceDraftId?: string
  /** Set when this approved line is on an active payroll export. Portal database only. */
  payrollExportId?: string
  /** Why Marek recorded a missed timesheet. Portal database only. */
  adminManualReason?: string
  adminManualBy?: string
  adminManualByName?: string
  adminManualAt?: string
}

export const RATE_CARD_LEVELS = ["placement", "client", "role-worker"] as const
export type RateCardLevel = (typeof RATE_CARD_LEVELS)[number]

export const SITE_CONTACT_STATUSES = ["pending", "confirmed", "disputed"] as const
export type SiteContactStatus = (typeof SITE_CONTACT_STATUSES)[number]

export type Builder = {
  id: string
  name: string
  notes?: string
  /** Builder PO used as the Xero invoice Reference. Portal database only. */
  poNumber?: string
  /** none: deduct a break only when recorded. auto30at8: pre-fill 30 min on shifts of 8h or more. */
  breakRule?: ClientBreakRule
  /** When true, daily fares are billed as a separate invoice line. Default is covered by the hourly charge. */
  billFares?: boolean
}

export const PLACEMENT_STATUSES = ["Active", "Ended", "Cancelled"] as const
export type PlacementStatus = (typeof PLACEMENT_STATUSES)[number]

export type Placement = {
  id: string
  placementRef: string
  builderId: string
  role: string
  siteName?: string
  suburb?: string
  workerIds?: string[]
  startDate?: string
  endDate?: string
  /** Active placements show on the builder home. Missing status is treated as Active. */
  status?: PlacementStatus
  /** Existing free-text rates stay available. Numeric cards live on RateCard. */
  rateToClientText?: string
  rateToWorkerText?: string
}

export const BUILDER_LOGIN_STATUSES = ["Active", "Disabled"] as const
export type BuilderLoginStatus = (typeof BUILDER_LOGIN_STATUSES)[number]

/** A builder contact who can sign in. Linked to one builder record. */
export type BuilderAccount = {
  id: string
  builderId: string
  name: string
  email: string
  status: BuilderLoginStatus
  createdAt: string
  updatedAt: string
  createdBy: string
}

export type RateCard = {
  id: string
  level: RateCardLevel
  placementId?: string
  placementRef?: string
  builderId?: string
  workerId?: string
  role: string
  payRate: number
  chargeRate: number
  faresApplicable: boolean
  dailyFares?: number
  saturdayChargeRate?: number
  sundayChargeRate?: number
  publicHolidayChargeRate?: number
  overtimeChargeRate?: number
  workersCompPercent?: number
  superPercent?: number
  startDate: string
  endDate?: string
  agreedBy?: string
  agreedOn?: string
}

export type RateSnapshot = {
  payRateUsed: number
  chargeRateUsed: number
  faresApplicable: boolean
  rateSource: RateCardLevel
  snapshotAt: string
  rateCardId: string
  dailyFares?: number
  workersCompPercent?: number
  superPercent?: number
  saturdayChargeRate?: number
  sundayChargeRate?: number
  publicHolidayChargeRate?: number
  overtimeChargeRate?: number
}

export type TimesheetSignedVersion = {
  start: string
  finish: string
  breakMinutes: number
  breakStart?: string
  totalHours: number
  supervisorName?: string
  supervisorEmail?: string
  supervisorRole?: string
  signaturePng?: string
  signatureIp?: string
  signatureUserAgent?: string
  status: TimesheetStatus
  approvedAt?: string
}

export type TimesheetCorrection = {
  at: string
  editorId: string
  editorName: string
  reason: string
  start: string
  finish: string
  breakMinutes: number
  breakStart?: string
  totalHours: number
  previous: {
    start: string
    finish: string
    breakMinutes: number
    breakStart?: string
    totalHours: number
  }
}

export type HeadshotStatus = "Pending" | "Approved" | "Rejected"

export type PortalDocument = {
  id: string
  workerId: string
  kind: "ticket" | "id" | "headshot"
  ticketType?: TicketType
  licenceKey?: string
  side?: PhotoSide
  contentType: string
  bytes: number
  createdAt: string
  verifiedAt?: string
  deleteBy?: string
  deletedAt?: string
  headshotStatus?: HeadshotStatus
  rejectReason?: string
  rejectedAt?: string
}

export const INVOICE_DRAFT_STATUSES = ["draft", "checked", "exported", "entered-in-xero", "issued", "paid", "void"] as const
export type InvoiceDraftStatus = (typeof INVOICE_DRAFT_STATUSES)[number]

export const INVOICE_QUERY_STATUSES = ["open", "resolved"] as const
export type InvoiceQueryStatus = (typeof INVOICE_QUERY_STATUSES)[number]

/** A builder hours query during the draft window. Portal only. No email is sent. */
export type InvoiceQuery = {
  id: string
  invoiceId: string
  builderId: string
  timesheetId?: string
  lineId?: string
  note: string
  status: InvoiceQueryStatus
  createdAt: string
  createdBy: string
  createdByName: string
  resolvedAt?: string
  resolvedBy?: string
  resolvedByName?: string
}

export const BUILDER_REPLY_STATUSES = ["pending", "confirmed", "disputed"] as const
export type BuilderReplyStatus = (typeof BUILDER_REPLY_STATUSES)[number]

export const INVOICE_LINE_KINDS = [
  "ordinary",
  "overtime-first",
  "overtime-after",
  "meal-penalty",
  "meal-allowance",
  "crib",
  "fares",
  "lafha",
  "vehicle",
] as const
export type InvoiceLineKind = (typeof INVOICE_LINE_KINDS)[number]

export type InvoiceLine = {
  lineId?: string
  kind?: InvoiceLineKind
  timesheetId: string
  workerId: string
  workerName: string
  role: string
  placementRef: string
  workDate: string
  start: string
  finish: string
  hoursWorked: number
  hoursBilled: number
  unitAmount: number
  lineAmount: number
  flags: string[]
  provisional: boolean
  minimumApplied: boolean
  description: string
}

export type InvoiceDraft = {
  id: string
  draftNumber: string
  builderId: string
  builderName: string
  poNumber?: string
  payWeek: string
  payWeekStart: string
  payWeekEnd: string
  invoiceDate: string
  dueDate: string
  lines: InvoiceLine[]
  subtotal: number
  gst: number
  total: number
  builderReplyStatus: BuilderReplyStatus
  status: InvoiceDraftStatus
  createdAt: string
  createdBy: string
  createdByName: string
  voidedAt?: string
  voidedBy?: string
  voidedByName?: string
  voidReason?: string
  exportedAt?: string
  xeroInvoiceNumber?: string
  /** Date the final invoice was sent from Xero. Portal mirrors this. */
  issueDate?: string
  issuedAt?: string
  issuedBy?: string
  issuedByName?: string
  paidAt?: string
  paidOn?: string
  paidBy?: string
  paidByName?: string
  /** Issued invoices stay locked until admin unlocks with a reason. */
  locked?: boolean
  unlockedAt?: string
  unlockedBy?: string
  unlockedByName?: string
  unlockReason?: string
}

export const PAYROLL_EXPORT_STATUSES = ["active", "void"] as const
export type PayrollExportStatus = (typeof PAYROLL_EXPORT_STATUSES)[number]

export type PayrollLine = {
  timesheetId: string
  workerId: string
  workerName: string
  workDate: string
  day: string
  start: string
  finish: string
  breakMinutes: number
  hoursWorked: number
  hoursPaid: number
  minimum4hApplied: boolean
  faresDay: number
  dayType: string
  flag: string
  payRateSnapshot: number
  grossPayCheck: number
  faresAmount: number
  superCheck: number
  penaltyNote: string
  ordinaryHours?: number
  overtimeFirstHours?: number
  overtimeAfterHours?: number
  penaltyHours?: number
  overtimeHours?: number
  mealAllowance?: number
  cribExtraHours?: number
  lafhaAmount?: number
  vehicleAmount?: number
  allowancesTotal?: number
}

export type PayrollWorkerTotal = {
  workerId: string
  workerName: string
  daysAttended: number
  hoursWorked: number
  hoursPaid: number
  grossPayCheck: number
  faresAmount: number
  superCheck: number
  mealAllowance?: number
  lafhaAmount?: number
  vehicleAmount?: number
}

export type PayrollExport = {
  id: string
  payWeek: string
  payWeekStart: string
  payWeekEnd: string
  payDay: string
  lines: PayrollLine[]
  workerTotals: PayrollWorkerTotal[]
  status: PayrollExportStatus
  createdAt: string
  createdBy: string
  createdByName: string
  voidedAt?: string
  voidedBy?: string
  voidedByName?: string
  voidReason?: string
}

export type AuditEvent = {
  id: string
  at: string
  actorId: string
  action: string
  target: string
  detail?: string
}

export type OtpChallenge = {
  id: string
  target: string
  channel: "sms" | "email"
  codeHash: string
  expiresAt: string
  attempts: number
  lockedUntil?: string
  createdAt: string
  ip?: string
  consumedAt?: string
}

export type SessionRole = "worker" | "admin" | "builder"

export type Session = {
  id: string
  /** Worker id, admin id, or builder account id. */
  workerId: string
  role: SessionRole
  /** Set when role is builder. Isolation uses this, never a client-supplied id. */
  builderId?: string
  createdAt: string
  expiresAt: string
}

export type MagicToken = {
  id: string
  workerId: string
  expiresAt: string
  usedAt?: string
}

export type OutboxItem = {
  id: string
  kind: string
  payload: Record<string, unknown>
  status: "pending" | "sent" | "failed" | "skipped-mock"
  attempts: number
  nextAttemptAt: string
  lastError?: string
  createdAt: string
}

export type NotificationRecord = {
  id: string
  at: string
  channel: "email" | "sms" | "whatsapp"
  to: string
  subject?: string
  body: string
  status: "sent" | "captured" | "stub" | "skipped"
}

export type InductionAttempt = {
  id: string
  workerId: string
  at: string
  score: number
  critical: number
  pass: boolean
  version: string
}

export type InductionRecord = {
  id: string
  workerId: string
  workerName: string
  score: number
  critical: number
  result: "Pass"
  version: string
  typedName: string
  signaturePng: string
  date: string
}

export type ReminderLog = {
  id: string
  workerId: string
  ticket: string
  kind: string
  expiry: string
  sentAt: string
}

export type StoredBlob = {
  id: string
  contentType: string
  base64: string
  url?: string
}

export function blankTicket(status = "No"): Ticket {
  return { status }
}

export function blankTickets(): Record<TicketType, Ticket> {
  return {
    whiteCard: blankTicket(),
    heights: blankTicket(),
    asbestosA: blankTicket(),
    asbestosB: blankTicket(),
    confinedSpace: blankTicket(),
    firstAid: blankTicket(),
    driverLicence: blankTicket(),
    other: blankTicket(),
  }
}

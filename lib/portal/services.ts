import {
  ADMIN_SESSION_MS,
  DOCUMENT_KEEP_MS,
  MAGIC_TTL_MS,
  OTP_IP_MAX,
  OTP_IP_WINDOW_MS,
  OTP_LOCK_MS,
  OTP_MAX_ATTEMPTS,
  OTP_MAX_SENDS,
  OTP_SEND_WINDOW_MS,
  OTP_TTL_MS,
  PASSPORT_TTL_MS,
  WORKER_SESSION_MS,
  adminEmail,
  adminMobile,
  sessionSecret,
  siteOrigin,
} from "@/lib/portal/config"
import {
  asTicketInputs,
  assessTickets,
  canAcceptShift,
  dueReminderStage,
  earliestExpiry,
  foldLicenceExpiries,
  warningWindowDays,
} from "@/lib/portal/compliance"
import { decryptString } from "@/lib/portal/crypto"
import { createInviteToken, readInviteToken } from "@/lib/portal/invite"
import { emailError, emailProblem, normaliseEmail } from "@/lib/portal/email"
import { twilioReady } from "@/lib/portal/notify"
import { WHAT_TO_BRING } from "@/lib/portal/seed"
import { addDays, daysBetween, formatDate, isMondayInSydney, parseCalendarDate, sydneyParts, sydneyToday } from "@/lib/portal/dates"
import { EXPIRING_PAGE_PATH, expiringCredentials, expiringWithinDays, weeklyTicketCheckBody, EMAIL_WINDOW_DAYS } from "@/lib/portal/expiring"
import { deletePrivateBlob, storePrivateBlob } from "@/lib/portal/blob"
import { contentTypeFor, sniffFile, stripJpegExif } from "@/lib/portal/files"
import {
  TICKET_PHOTO_MAX_BYTES,
  TICKET_PHOTO_TYPES,
  activeTicketPhotos,
  heldLicenceExpiries,
  isOtherLicence,
  isPhotoLicenceKey,
  isTicketType,
  licenceLabel,
  missingPhotoMessage,
  requiredPhotoSlots,
  slotsFromWorker,
} from "@/lib/portal/ticket-photos"
import { breakChoiceProblem, hoursSignStamp, hoursWarnings, isWorkThroughChoice, onQuarterHour, paidHours } from "@/lib/portal/hours"
import { contactAsk, contactSentence } from "@/lib/portal/business-phone"
import { olderThanDays, payWeek, timesheetIsSigned, timesheetReminder, weekContaining } from "@/lib/portal/pay"
import { includeInThursdaySiteEmail, siteHoursEmailLine, timesheetCountsAsSigned } from "@/lib/portal/unsigned"
import { randomInt } from "crypto"
import { newId, sha256 } from "@/lib/portal/id"
import { INDUCTION_VERSION, QUESTIONS, scoreAnswers } from "@/lib/portal/induction"
import { BOOK_IP_MAX, BOOK_IP_WINDOW_MS, BOOK_REPEAT_MS, bookAlertBody, checkBookLabour, placementProperties, sameBookedRequest } from "@/lib/portal/book-labour"
import { assertNotionPayloadSafe, offerNotionProperties, preferPayWeekProperty, timesheetNotionProperties, toNotionProperties, workerNotionProperties, writeNotionProperties } from "@/lib/portal/notion/map"
import { toE164 } from "@/lib/portal/phone"
import { SENSITIVE_MESSAGE, sensitiveMessage } from "@/lib/portal/privacy"
import { acceptedHeldLabel } from "@/lib/portal/ticket-catalogue"
import { storedHealthProblem } from "@/lib/portal/health"
import { storedTicketDates, ticketEntryProblem, ticketNumberProblem, type TicketEntry } from "@/lib/portal/ticket-entry"
import { workDoneProblem, workDoneText } from "@/lib/portal/work-done"
import type { Notify } from "@/lib/portal/notify"
import type { Store } from "@/lib/portal/store"
import {
  ROLES,
  needsRoleLicence,
  blankTickets,
  SUPERVISOR_ROLES,
  TICKET_ANSWERS,
  WORK_AREAS,
  TICKET_LABELS,
  TICKET_TYPES,
  VEVO_RESULTS,
  VERIFICATION_METHODS,
  type LicenceCheck,
  type Offer,
  type PhotoSide,
  type Session,
  type Ticket,
  type TicketType,
  SITE_CONTACT_STATUSES,
  type SiteContactStatus,
  type Timesheet,
  type Worker,
  type ClientBreakRule,
  type WorkThroughChoice,
} from "@/lib/portal/types"
import { lookupFromTimesheet, resolveRateCard, snapshotFromRate } from "@/lib/portal/rate-cards"
import { appendCorrection, preserveOriginalSigned } from "@/lib/portal/timesheet-history"
import { z } from "zod"

export type Ctx = {
  store: Store
  now: Date
  mode: "mock" | "live"
  notify: Notify
}

type Err = { ok: false; error: string; code?: string }

function fail(error: string, code?: string): Err {
  return { ok: false, error, code }
}

function pepper(code: string) {
  return sha256(sessionSecret() + ":" + code)
}

async function audit(ctx: Ctx, actorId: string, action: string, target: string, detail?: string) {
  await ctx.store.audits.save({
    id: newId("aud"),
    at: ctx.now.toISOString(),
    actorId,
    action,
    target,
    detail,
  })
}

async function enqueue(ctx: Ctx, kind: string, payload: Record<string, unknown>) {
  await ctx.store.outbox.save({
    id: newId("out"),
    kind,
    payload,
    status: ctx.mode === "mock" ? "skipped-mock" : "pending",
    attempts: 0,
    nextAttemptAt: ctx.now.toISOString(),
    createdAt: ctx.now.toISOString(),
  })
}

async function persistWorker(ctx: Ctx, worker: Worker) {
  const properties = workerNotionProperties(worker)
  worker.updatedAt = ctx.now.toISOString()
  await ctx.store.workers.save(worker)
  await enqueue(ctx, "workers", { mobile: worker.mobile, properties })
}

async function findWorkerByMobile(ctx: Ctx, mobile: string) {
  return (await ctx.store.workers.all()).find((worker) => worker.mobile === mobile) || null
}

function texts(values: Array<string | undefined>) {
  const hit = values.map((value) => (value ? sensitiveMessage(value) : null)).find(Boolean)
  return hit || null
}

async function alertMav(ctx: Ctx, subject: string, body: string) {
  await ctx.notify.email({ to: adminEmail(), subject, body })
  await ctx.notify.whatsapp(adminMobile(), subject + "\n" + body)
}

function within(iso: string, now: Date, windowMs: number) {
  return now.getTime() - Date.parse(iso) <= windowMs
}

export function loginSms(code: string) {
  return code + " is your MS Workforce code. It expires in 10 minutes.\n\n@www.msworkforce.au #" + code
}

export function loginEmail(code: string) {
  return code + " is your MS Workforce code. It expires in 10 minutes."
}

function textsOpen(ctx: Ctx) {
  return ctx.mode === "mock" || twilioReady()
}

async function notifyMobile(ctx: Ctx, person: { mobile: string; email?: string }, body: string, subject: string) {
  if (textsOpen(ctx)) {
    await ctx.notify.sms(person.mobile, body)
    return
  }
  if (person.email) await ctx.notify.email({ to: person.email, subject, body })
}

const ALREADY_JOINED = "Looks like you've already joined. Log in instead."

export async function issueOtp(
  ctx: Ctx,
  target: string,
  channel: "sms" | "email",
  ip: string,
  deliver: (code: string) => Promise<void>,
) {
  const challenges = await ctx.store.challenges.all()
  const recent = challenges.filter((item) => item.target === target && within(item.createdAt, ctx.now, OTP_SEND_WINDOW_MS))
  if (recent.some((item) => item.lockedUntil && Date.parse(item.lockedUntil) > ctx.now.getTime())) {
    return fail("Too many tries. Wait 15 minutes, then request a new code.", "locked")
  }
  if (recent.length >= OTP_MAX_SENDS) return fail("Wait a few minutes before asking for another code.", "rate")
  const ipCount = challenges.filter((item) => item.ip === ip && within(item.createdAt, ctx.now, OTP_IP_WINDOW_MS)).length
  if (ipCount >= OTP_IP_MAX) return fail("Too many codes from this connection. Try again later.", "rate")
  for (const older of challenges.filter((item) => item.target === target && !item.consumedAt)) {
    older.consumedAt = ctx.now.toISOString()
    await ctx.store.challenges.save(older)
  }
  const code = String(randomInt(0, 1000000)).padStart(6, "0")
  await ctx.store.challenges.save({
    id: newId("otp"),
    target,
    channel,
    codeHash: pepper(code),
    expiresAt: new Date(ctx.now.getTime() + OTP_TTL_MS).toISOString(),
    attempts: 0,
    createdAt: ctx.now.toISOString(),
    ip,
  })
  try {
    await deliver(code)
  } catch {
    return fail("We could not send the code. Try again in a minute.")
  }
  return { ok: true as const, devCode: ctx.mode === "mock" ? code : undefined }
}

async function findWorkersByEmail(ctx: Ctx, email: string) {
  const wanted = normaliseEmail(email)
  return (await ctx.store.workers.all()).filter((worker) => worker.email?.toLowerCase() === wanted)
}

export async function consumeOtp(ctx: Ctx, mobile: string, code: string) {
  const challenges = (await ctx.store.challenges.all())
    .filter((item) => item.target === mobile && !item.consumedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))
  const latest = challenges[0]
  if (!latest) return fail("Request a code first.")
  if (latest.lockedUntil && Date.parse(latest.lockedUntil) > ctx.now.getTime()) {
    return fail("Too many tries. Wait 15 minutes, then request a new code.", "locked")
  }
  if (Date.parse(latest.expiresAt) < ctx.now.getTime()) return fail("That code has expired. Request a new one.")
  if (latest.codeHash !== pepper(code.trim())) {
    latest.attempts += 1
    if (latest.attempts >= OTP_MAX_ATTEMPTS) {
      latest.lockedUntil = new Date(ctx.now.getTime() + OTP_LOCK_MS).toISOString()
    }
    await ctx.store.challenges.save(latest)
    return fail(
      latest.lockedUntil ? "Too many tries. Wait 15 minutes, then request a new code." : "That code is not right.",
      latest.lockedUntil ? "locked" : "bad-code",
    )
  }
  latest.consumedAt = ctx.now.toISOString()
  await ctx.store.challenges.save(latest)
  return { ok: true as const }
}

export async function requestOtp(ctx: Ctx, input: { mobile: string; ip: string }) {
  const mobile = toE164(input.mobile)
  if (!mobile) return fail("Enter an Australian mobile, like 0400 000 000.")
  const worker = await findWorkerByMobile(ctx, mobile)
  if (!worker) return fail("That mobile is not on file. Apply for work first.", "unknown")
  if (worker.status === "Inactive") return fail("This account is inactive. " + contactSentence() + ".")
  if (ctx.mode === "live" && !twilioReady()) return fail("Log in with the code we email you.")
  return issueOtp(ctx, mobile, "sms", input.ip, (code) => ctx.notify.sms(mobile, loginSms(code), "Login code sent"))
}

async function deliverEmailCode(ctx: Ctx, email: string, code: string) {
  await ctx.notify.email({
    to: email,
    subject: "Your MS Workforce code",
    body: loginEmail(code),
    logBody: "Login code sent",
  })
}

export async function requestEmailOtp(ctx: Ctx, input: { email: string; ip: string }) {
  const problem = emailProblem(input.email, input.email, true)
  if (problem) return fail(emailError(problem))
  const email = normaliseEmail(input.email)
  const matches = await findWorkersByEmail(ctx, email)
  if (matches.length > 1) return fail(contactSentence() + ".")
  const worker = matches[0]
  if (!worker) return fail("That email is not on file. Apply for work first.", "unknown")
  if (worker.status === "Inactive") return fail("This account is inactive. " + contactSentence() + ".")
  return issueOtp(ctx, email, "email", input.ip, (code) => deliverEmailCode(ctx, email, code))
}

export async function requestJoinCode(ctx: Ctx, input: { mobile: string; ip: string }) {
  const mobile = toE164(input.mobile)
  if (!mobile) return fail("Enter an Australian mobile, like 0400 000 000.")
  const worker = await findWorkerByMobile(ctx, mobile)
  if (worker) return fail(ALREADY_JOINED, "exists")
  if (ctx.mode === "live" && !twilioReady()) return fail("Use the email code.")
  return issueOtp(ctx, mobile, "sms", input.ip, (code) => ctx.notify.sms(mobile, loginSms(code), "Login code sent"))
}

export async function requestJoinEmail(ctx: Ctx, input: { email: string; ip: string }) {
  const problem = emailProblem(input.email, input.email, true)
  if (problem) return fail(emailError(problem))
  const email = normaliseEmail(input.email)
  const matches = await findWorkersByEmail(ctx, email)
  if (matches.length) return fail(ALREADY_JOINED, "exists")
  return issueOtp(ctx, email, "email", input.ip, (code) => deliverEmailCode(ctx, email, code))
}

export async function verifyOtp(ctx: Ctx, input: { mobile: string; code: string }) {
  const mobile = toE164(input.mobile)
  if (!mobile) return fail("Enter an Australian mobile, like 0400 000 000.")
  const consumed = await consumeOtp(ctx, mobile, input.code)
  if (!consumed.ok) return consumed
  const worker = await findWorkerByMobile(ctx, mobile)
  if (!worker || worker.status === "Inactive") return fail("This account is inactive. " + contactSentence() + ".")
  if (worker.role === "admin") return { ok: true as const, needsTotp: true as const, workerId: worker.id }
  const session = await openSession(ctx, worker)
  return { ok: true as const, needsTotp: false as const, session }
}

export async function verifyEmailOtp(ctx: Ctx, input: { email: string; code: string }) {
  const problem = emailProblem(input.email, input.email, true)
  if (problem) return fail(emailError(problem))
  const email = normaliseEmail(input.email)
  const consumed = await consumeOtp(ctx, email, input.code)
  if (!consumed.ok) return consumed
  const matches = await findWorkersByEmail(ctx, email)
  const worker = matches.length === 1 ? matches[0] : null
  if (!worker || worker.status === "Inactive") return fail("This account is inactive. " + contactSentence() + ".")
  if (worker.role === "admin") return { ok: true as const, needsTotp: true as const, workerId: worker.id }
  const session = await openSession(ctx, worker)
  return { ok: true as const, needsTotp: false as const, session }
}

export async function confirmAdminTotp(ctx: Ctx, workerId: string, code: string) {
  const { adminTotpSecret } = await import("@/lib/portal/config")
  const { verifyTotp } = await import("@/lib/portal/totp")
  const worker = await ctx.store.workers.get(workerId)
  if (!worker || worker.role !== "admin") return fail("Marek's login is required.")
  if (!verifyTotp(code, adminTotpSecret(), ctx.now.getTime())) return fail("That authenticator code is not right.")
  const session = await openSession(ctx, worker)
  return { ok: true as const, session }
}

async function openSession(ctx: Ctx, worker: Worker): Promise<Session> {
  const session: Session = {
    id: newId("ses"),
    workerId: worker.id,
    role: worker.role,
    createdAt: ctx.now.toISOString(),
    expiresAt: new Date(ctx.now.getTime() + (worker.role === "admin" ? ADMIN_SESSION_MS : WORKER_SESSION_MS)).toISOString(),
  }
  await ctx.store.sessions.save(session)
  await audit(ctx, worker.id, "login", worker.id)
  return session
}

export async function renewWorkerSession(ctx: Ctx, sessionId: string) {
  const session = await ctx.store.sessions.get(sessionId)
  if (!session || session.role !== "worker") return { ok: true as const, renewed: false as const }
  const next = { ...session, expiresAt: new Date(ctx.now.getTime() + WORKER_SESSION_MS).toISOString() }
  await ctx.store.sessions.save(next)
  return { ok: true as const, renewed: true as const, session: next }
}

export async function requestMagicLink(ctx: Ctx, input: { email: string; confirmEmail: string; origin: string }) {
  const problem = emailProblem(input.email, input.confirmEmail, true)
  if (problem) return fail(emailError(problem))
  const email = input.email.trim().toLowerCase()
  const worker = (await ctx.store.workers.all()).find((item) => item.email?.toLowerCase() === email)
  if (!worker) {
    return fail(twilioReady() ? "That email is not on file. Try your mobile instead." : "That email is not on file. Apply for work first.", "unknown")
  }
  if (worker.status === "Inactive") return fail("This account is inactive. " + contactSentence() + ".")
  const token = newId("magic") + newId()
  await ctx.store.magics.save({
    id: sha256(token),
    workerId: worker.id,
    expiresAt: new Date(ctx.now.getTime() + MAGIC_TTL_MS).toISOString(),
  })
  const link = input.origin.replace(/\/$/, "") + "/api/portal/auth/magic?token=" + token
  await ctx.notify.email({
    to: email,
    subject: "Your MS Workforce login link",
    body: "Tap this link to log in. It expires in 30 minutes.\n\n" + link,
  })
  return { ok: true as const, devLink: ctx.mode === "mock" ? link : undefined }
}

export async function consumeMagicLink(ctx: Ctx, token: string) {
  const row = await ctx.store.magics.get(sha256(token))
  if (!row || row.usedAt || Date.parse(row.expiresAt) < ctx.now.getTime()) {
    return fail("That login link has expired. Request a new one.")
  }
  row.usedAt = ctx.now.toISOString()
  await ctx.store.magics.save(row)
  const worker = await ctx.store.workers.get(row.workerId)
  if (!worker || worker.status === "Inactive") return fail("This account is inactive. " + contactSentence() + ".")
  if (worker.role === "admin") return { ok: true as const, needsTotp: true as const, workerId: worker.id }
  const session = await openSession(ctx, worker)
  return { ok: true as const, needsTotp: false as const, session }
}

const applySchema = z.object({
  name: z.string().trim().min(2).max(80),
  mobile: z.string(),
  email: z.string().trim().min(3).max(120),
  confirmEmail: z.string().trim().min(3).max(120),
  suburb: z.string().trim().min(2).max(80),
  roles: z.array(z.enum(ROLES)).min(1),
  roleLicence: z.string().trim().max(80).optional(),
  experience: z.string().trim().max(1000).optional(),
  whatsappOk: z.boolean(),
  privacyConsent: z.literal(true),
  tickets: z.object({
    whiteCard: z.enum(TICKET_ANSWERS),
    heights: z.enum(TICKET_ANSWERS),
    asbestosA: z.enum(TICKET_ANSWERS),
    asbestosB: z.enum(TICKET_ANSWERS),
    confinedSpace: z.enum(TICKET_ANSWERS),
    firstAid: z.enum(TICKET_ANSWERS),
    driverLicence: z.enum(TICKET_ANSWERS),
  }),
})

const joinDetailsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  mobile: z.string(),
  email: z.string().trim().min(3).max(120),
  confirmEmail: z.string().trim().min(3).max(120),
  suburb: z.string().trim().min(2).max(80),
  postcode: z.string().trim().regex(/^\d{4}$/),
  roles: z.array(z.enum(ROLES)).min(1),
  roleLicence: z.string().trim().max(80).optional(),
  experience: z.string().trim().max(1000).optional(),
  privacyConsent: z.literal(true),
  inviteToken: z.string().max(4000).optional(),
})

export type JoinDetails = {
  name: string
  mobile: string
  email: string
  suburb: string
  postcode: string
  roles: string[]
  roleLicence?: string
  experience: string
  invitedAs?: string
}

export async function prepareJoin(ctx: Ctx, input: unknown, ip: string) {
  const parsed = joinDetailsSchema.safeParse(input)
  if (!parsed.success) return fail("Check the form and try again.")
  const data = parsed.data
  const sensitive = texts([data.name, data.experience, data.roleLicence, data.suburb, data.email, data.postcode])
  if (sensitive) return fail(sensitive)
  const mobile = toE164(data.mobile)
  if (!mobile) return fail("Enter an Australian mobile, like 0400 000 000.")
  if (await findWorkerByMobile(ctx, mobile)) return fail(ALREADY_JOINED, "exists")
  const emailProblemFound = emailProblem(data.email, data.confirmEmail, true)
  if (emailProblemFound) return fail(emailError(emailProblemFound))
  const email = normaliseEmail(data.email)
  const emailTaken = await findWorkersByEmail(ctx, email)
  if (emailTaken.length) return fail(ALREADY_JOINED, "exists")
  const sent = await requestJoinEmail(ctx, { email, ip })
  if (!sent.ok) return sent
  const draft: JoinDetails = {
    name: data.name,
    mobile,
    email,
    suburb: data.suburb,
    postcode: data.postcode,
    roles: data.roles,
    roleLicence: needsRoleLicence(data.roles) ? data.roleLicence || "" : "",
    experience: data.experience || "",
  }
  if (data.inviteToken) {
    const invite = readInviteToken(data.inviteToken, ctx.now.getTime())
    if (invite.ok) draft.invitedAs = invite.invitedAs
  }
  return { ok: true as const, devCode: sent.devCode, draft }
}

export async function makeWorkerInvite(ctx: Ctx, input: unknown) {
  const parsed = z
    .object({
      name: z.string().trim().min(2).max(80),
      mobile: z.string(),
    })
    .safeParse(input)
  if (!parsed.success) return fail("Check the name and mobile.")
  const sensitive = texts([parsed.data.name])
  if (sensitive) return fail(sensitive)
  const mobile = toE164(parsed.data.mobile)
  if (!mobile) return fail("Enter an Australian mobile, like 0400 000 000.")
  const token = createInviteToken(parsed.data.name, mobile, ctx.now.getTime())
  return { ok: true as const, path: "/portal/join?invite=" + encodeURIComponent(token) }
}

export async function resendJoinCode(ctx: Ctx, email: string, ip: string) {
  return requestJoinEmail(ctx, { email, ip })
}

export async function finishJoin(ctx: Ctx, draft: JoinDetails, code: string) {
  const existing = await findWorkerByMobile(ctx, draft.mobile)
  if (existing) return fail(ALREADY_JOINED, "exists")
  const email = normaliseEmail(draft.email)
  if (!email) return fail("Enter your email.")
  const consumed = await consumeOtp(ctx, email, code)
  if (!consumed.ok) return consumed
  const again = await findWorkerByMobile(ctx, draft.mobile)
  if (again) return fail(ALREADY_JOINED, "exists")
  const emailTaken = await findWorkersByEmail(ctx, email)
  if (emailTaken.length) return fail(ALREADY_JOINED, "exists")
  const nowIso = ctx.now.toISOString()
  const worker: Worker = {
    id: newId("w"),
    role: "worker",
    name: draft.name,
    mobile: draft.mobile,
    email,
    suburb: draft.suburb,
    postcode: draft.postcode,
    status: "Applicant",
    roles: draft.roles,
    roleLicence: draft.roleLicence || undefined,
    experience: draft.experience,
    whatsappOk: false,
    privacyConsent: true,
    tickets: blankTickets(),
    createdAt: nowIso,
    updatedAt: nowIso,
    invitedAs: draft.invitedAs,
  }
  await persistWorker(ctx, worker)
  await audit(ctx, worker.id, "apply", worker.id)
  if (worker.invitedAs) await audit(ctx, worker.id, "invite", worker.id, worker.invitedAs)
  const session = await openSession(ctx, worker)
  return { ok: true as const, session }
}

export async function submitApplication(ctx: Ctx, input: unknown) {
  const parsed = applySchema.safeParse(input)
  if (!parsed.success) return fail("Check the form and try again.")
  const data = parsed.data
  const sensitive = texts([data.name, data.experience, data.roleLicence, data.suburb, data.email])
  if (sensitive) return fail(sensitive)
  const mobile = toE164(data.mobile)
  if (!mobile) return fail("Enter an Australian mobile, like 0400 000 000.")
  const emailProblemFound = emailProblem(data.email, data.confirmEmail, true)
  if (emailProblemFound) return fail(emailError(emailProblemFound))
  const email = normaliseEmail(data.email)
  const existing = await findWorkerByMobile(ctx, mobile)
  const emailOwner = (await findWorkersByEmail(ctx, email)).find((worker) => worker.mobile !== mobile)
  if (emailOwner?.role === "admin" || existing?.role === "admin") return fail("Use the admin login for this mobile.")
  if (emailOwner) return fail("Looks like you've already applied. Log in instead.", "exists")
  if (existing && existing.status !== "Applicant") {
    return fail("Looks like you've already applied. Log in instead.", "exists")
  }
  const nowIso = ctx.now.toISOString()
  const worker: Worker = existing || {
    id: newId("w"),
    role: "worker",
    name: data.name,
    mobile,
    status: "Applicant",
    roles: [],
    whatsappOk: false,
    privacyConsent: false,
    tickets: {
      whiteCard: { status: "No" },
      heights: { status: "No" },
      asbestosA: { status: "No" },
      asbestosB: { status: "No" },
      confinedSpace: { status: "No" },
      firstAid: { status: "No" },
      driverLicence: { status: "No" },
      other: { status: "No" },
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  }
  worker.name = data.name
  worker.mobile = mobile
  worker.email = email
  worker.suburb = data.suburb
  worker.roles = data.roles
  worker.roleLicence = needsRoleLicence(data.roles) ? data.roleLicence || undefined : undefined
  worker.experience = data.experience
  worker.whatsappOk = data.whatsappOk
  worker.privacyConsent = true
  worker.status = "Applicant"
  for (const type of ["whiteCard", "heights", "asbestosA", "asbestosB", "confinedSpace", "firstAid", "driverLicence"] as const) {
    worker.tickets[type] = { ...worker.tickets[type], status: data.tickets[type] }
  }
  await persistWorker(ctx, worker)
  await audit(ctx, worker.id, existing ? "apply-update" : "apply", worker.id)
  return { ok: true as const, created: !existing }
}

export async function saveOnboarding(ctx: Ctx, workerId: string, patch: Record<string, unknown>) {
  const worker = await ctx.store.workers.get(workerId)
  if (!worker || worker.role !== "admin" && worker.id !== workerId) return fail("Log in again.")
  if (worker.role === "admin") return fail("Admin accounts do not onboard.")
  const sensitive = texts([
    stringOf(patch.address),
    stringOf(patch.emergencyContact),
    stringOf(patch.visaSubclass),
    stringOf(patch.typedName),
    stringOf(patch.preferredName),
    stringOf(patch.workHistory),
    stringOf(patch.medicalNotes),
    stringOf(patch.injury),
  ])
  if (sensitive) return fail(SENSITIVE_MESSAGE)
  if ("allergies" in patch || "injury" in patch || "medicalConditions" in patch) {
    const healthProblem = storedHealthProblem({
      allergies: typeof patch.allergies === "string" ? patch.allergies : worker.allergies,
      allergyTypes: Array.isArray(patch.allergyTypes) ? patch.allergyTypes.map(String) : worker.allergyTypes,
      anaphylaxis: typeof patch.anaphylaxis === "string" ? patch.anaphylaxis : worker.anaphylaxis,
      epipen: typeof patch.epipen === "string" ? patch.epipen : worker.epipen,
      medicalConditions: Array.isArray(patch.medicalConditions) ? patch.medicalConditions.map(String) : worker.medicalConditions,
      injury: typeof patch.injury === "string" ? patch.injury : worker.injury,
      tasksAffected: Array.isArray(patch.tasksAffected) ? patch.tasksAffected.map(String) : worker.tasksAffected,
      medicalNotes: typeof patch.medicalNotes === "string" ? patch.medicalNotes : worker.medicalNotes,
    })
    if (healthProblem) return fail(healthProblem)
  }
  const dob = readDate(patch.dob, "date of birth", sydneyToday(ctx.now))
  if ("error" in dob) return fail(dob.error)
  const visaExpiry = readDate(patch.visaExpiry, "visa expiry")
  if ("error" in visaExpiry) return fail(visaExpiry.error)
  const availableFrom = readDate(patch.availableFrom, "start date")
  if ("error" in availableFrom) return fail(availableFrom.error)
  if ("value" in dob) worker.dob = dob.value
  if ("value" in visaExpiry) worker.visaExpiry = visaExpiry.value
  if ("value" in availableFrom) worker.availableFrom = availableFrom.value
  if (typeof patch.preferredName === "string") worker.preferredName = patch.preferredName
  if (typeof patch.address === "string") worker.address = patch.address
  if (typeof patch.postcode === "string") worker.postcode = patch.postcode
  if (typeof patch.emergencyContact === "string") worker.emergencyContact = patch.emergencyContact
  if (typeof patch.emergencyRelationship === "string") worker.emergencyRelationship = patch.emergencyRelationship
  if (typeof patch.emergencyPhone === "string") worker.emergencyPhone = toE164(patch.emergencyPhone) || patch.emergencyPhone
  if (typeof patch.rtw === "string") {
    worker.rtw = patch.rtw === "Citizen - passport" ? "Australian citizen" : patch.rtw === "Visa - VEVO" ? "Visa holder" : patch.rtw
    if (worker.rtw === "Australian citizen" || worker.rtw === "Permanent resident" || worker.rtw === "New Zealand citizen") {
      worker.rightToWork = "Yes"
    }
  }
  if (typeof patch.vevoConsent === "boolean") worker.vevoConsent = patch.vevoConsent
  if (typeof patch.vevoMethod === "string") worker.vevoMethod = patch.vevoMethod
  if (typeof patch.visaSubclass === "string") worker.visaSubclass = patch.visaSubclass
  if (Array.isArray(patch.workAreas)) {
    worker.workAreas = patch.workAreas.map(String).filter((area) => (WORK_AREAS as readonly string[]).includes(area))
  }
  if (Array.isArray(patch.workDays)) worker.workDays = patch.workDays.map(String)
  if (typeof patch.experienceLevel === "string") worker.experienceLevel = patch.experienceLevel
  if (typeof patch.workHistory === "string") worker.workHistory = patch.workHistory
  if (typeof patch.constructionRecent === "string") worker.constructionRecent = patch.constructionRecent
  if (typeof patch.transport === "string") worker.transport = patch.transport
  if (typeof patch.fitness === "string") {
    worker.fitness = patch.fitness === "Yes" ? "Yes, I can safely do these tasks" : patch.fitness
  }
  if (typeof patch.allergies === "string") worker.allergies = patch.allergies
  if (Array.isArray(patch.allergyTypes)) worker.allergyTypes = patch.allergyTypes.map(String)
  if (typeof patch.anaphylaxis === "string") worker.anaphylaxis = patch.anaphylaxis
  if (typeof patch.epipen === "string") worker.epipen = patch.epipen
  if (Array.isArray(patch.medicalConditions)) worker.medicalConditions = patch.medicalConditions.map(String)
  if (typeof patch.injury === "string") worker.injury = patch.injury
  if (Array.isArray(patch.tasksAffected)) worker.tasksAffected = patch.tasksAffected.map(String)
  if (typeof patch.safetyMedication === "string") worker.safetyMedication = patch.safetyMedication
  if (typeof patch.medicalSharing === "string") worker.medicalSharing = patch.medicalSharing
  if (typeof patch.medicalNotes === "string") worker.medicalNotes = patch.medicalNotes
  if (typeof patch.licenceState === "string") worker.licenceState = patch.licenceState
  if (typeof patch.daConsent === "boolean") worker.daConsent = patch.daConsent
  if (typeof patch.declaration === "boolean") worker.declaration = patch.declaration
  if (typeof patch.healthConsent === "boolean") worker.healthConsent = patch.healthConsent
  if (typeof patch.policiesAck === "boolean") worker.policiesAck = patch.policiesAck
  if (typeof patch.contractReceived === "string") worker.contractReceived = patch.contractReceived
  if (typeof patch.contractAccepted === "boolean") worker.contractAccepted = patch.contractAccepted
  if (typeof patch.privacyConsent === "boolean") worker.privacyConsent = patch.privacyConsent
  if (typeof patch.signaturePng === "string") worker.signaturePng = patch.signaturePng
  if (worker.status === "Applicant") worker.status = "Onboarding"
  if (patch.finish === true) {
    if (!worker.signaturePng || !stringOf(patch.typedName)) return fail("Type your name and sign to finish.")
    if (!worker.policiesAck || !worker.privacyConsent || !worker.healthConsent || !worker.declaration) {
      return fail("Tick the policy, privacy, health and fitness boxes to finish.")
    }
    if (!worker.onboardingSubmitted) {
      const missing = missingPhotoMessage(slotsFromWorker(worker), await workerDocs(ctx, workerId), workerId)
      if (missing) return fail(missing)
    }
    const today = sydneyToday(ctx.now)
    worker.termsSignedOn = today
    worker.onboardingSubmitted = today
    worker.formStatus = "Onboarding complete"
  }
  await persistWorker(ctx, worker)
  await audit(ctx, worker.id, "onboarding", worker.id)
  return { ok: true as const }
}

export async function saveMyDetails(
  ctx: Ctx,
  workerId: string,
  input: { suburb: string; postcode: string },
) {
  const worker = await ctx.store.workers.get(workerId)
  if (!worker || worker.role !== "worker") return fail("Log in again.")
  const sensitive = texts([input.suburb, input.postcode])
  if (sensitive) return fail(SENSITIVE_MESSAGE)
  worker.suburb = input.suburb.trim()
  worker.postcode = input.postcode.trim()
  await persistWorker(ctx, worker)
  await audit(ctx, workerId, "update-details", workerId, "Updated suburb or postcode.")
  return { ok: true as const }
}

export async function readSafety(ctx: Ctx, actorId: string, workerId: string) {
  const actor = await ctx.store.workers.get(actorId)
  const worker = await ctx.store.workers.get(workerId)
  if (!actor || !worker || worker.role !== "worker") return fail("Log in again.")
  if (actor.role !== "admin" && actor.id !== workerId) return fail("You can't open another person's safety info.")
  return {
    ok: true as const,
    safety: {
      emergencyContact: worker.emergencyContact || "",
      emergencyRelationship: worker.emergencyRelationship || "",
      emergencyPhone: worker.emergencyPhone || "",
      allergies: worker.allergies || "",
      allergyTypes: worker.allergyTypes || [],
      anaphylaxis: worker.anaphylaxis || "",
      epipen: worker.epipen || "",
      medicalConditions: worker.medicalConditions || [],
      injury: worker.injury || "",
      tasksAffected: worker.tasksAffected || [],
      safetyMedication: worker.safetyMedication || "",
      medicalSharing: worker.medicalSharing || "",
      healthConsent: Boolean(worker.healthConsent),
    },
  }
}

export async function saveSafety(
  ctx: Ctx,
  workerId: string,
  input: {
    consent: boolean
    emergencyContact: string
    emergencyRelationship: string
    emergencyPhone: string
    allergies: string
    allergyTypes: string[]
    anaphylaxis: string
    epipen: string
    medicalConditions: string[]
    injury: string
    tasksAffected: string[]
    medicalNotes?: string
    safetyMedication: string
    medicalSharing: string
  },
) {
  const worker = await ctx.store.workers.get(workerId)
  if (!worker || worker.role !== "worker") return fail("Log in again.")
  if (!input.consent) return fail("Tick the box to let MS Workforce keep this.")
  const healthProblem = storedHealthProblem(input)
  if (healthProblem) return fail(healthProblem)
  const sensitive = texts([input.emergencyContact, input.emergencyPhone, input.injury, input.medicalNotes])
  if (sensitive) return fail(SENSITIVE_MESSAGE)
  worker.emergencyContact = input.emergencyContact.trim()
  worker.emergencyRelationship = input.emergencyRelationship
  worker.emergencyPhone = toE164(input.emergencyPhone) || input.emergencyPhone.trim()
  worker.allergies = input.allergies
  worker.allergyTypes = input.allergyTypes
  worker.anaphylaxis = input.anaphylaxis
  worker.epipen = input.epipen
  worker.medicalConditions = input.medicalConditions
  worker.injury = input.injury.trim()
  worker.tasksAffected = input.tasksAffected
  worker.safetyMedication = input.safetyMedication
  worker.medicalSharing = input.medicalSharing
  if (typeof input.medicalNotes === "string") worker.medicalNotes = input.medicalNotes
  worker.healthConsent = true
  await persistWorker(ctx, worker)
  await audit(ctx, workerId, "update-safety", workerId, "Safety info updated.")
  return { ok: true as const }
}

function stringOf(value: unknown) {
  return typeof value === "string" ? value : ""
}

function readDate(value: unknown, label: string, today?: string): { skip: true } | { value: string } | { error: string } {
  if (typeof value !== "string") return { skip: true }
  const trimmed = value.trim()
  if (!trimmed) return { value: "" }
  const iso = parseCalendarDate(trimmed)
  if (!iso) return { error: "Enter a " + label + "." }
  if (today && iso > today) return { error: "That " + label + " is in the future." }
  return { value: iso }
}

function freshTicket(status: string): Ticket {
  return {
    status,
    pendingCheck: status === "Yes, I have it",
  }
}

function withWorkerEntry(previous: Ticket | undefined, status: string, entry: TicketEntry, today: string, key: string): { ok: true; ticket: Ticket; changed: boolean } | { ok: false; error: string } {
  if (status !== "Yes, I have it") return { ok: true, ticket: freshTicket(status), changed: previous?.status !== status || Boolean(previous?.checkedAt) }
  const problem = ticketEntryProblem(entry, today, key)
  if (problem) return { ok: false, error: problem }
  const number = (entry.number || "").trim()
  const dates = storedTicketDates(entry, key)
  const expiry = dates.expiry
  const issued = dates.issued
  const cardNumber = key === "driverLicence" ? (entry.cardNumber || "").trim() : undefined
  const changed =
    !previous?.checkedAt ||
    previous.number !== number ||
    (previous.expiry || null) !== expiry ||
    (previous.issued || null) !== issued ||
    (previous.cardNumber || "") !== (cardNumber || "") ||
    previous.status !== status
  return {
    ok: true,
    changed,
    ticket: {
      status,
      number,
      cardNumber,
      expiry,
      issued,
      pendingCheck: changed,
      checkedBy: changed ? undefined : previous?.checkedBy,
      checkedAt: changed ? undefined : previous?.checkedAt,
      photosDeletedAt: changed ? undefined : previous?.photosDeletedAt,
    },
  }
}

async function workerDocs(ctx: Ctx, workerId: string) {
  return (await ctx.store.documents.all()).filter((doc) => doc.workerId === workerId)
}

export async function saveTicket(ctx: Ctx, workerId: string, type: TicketType, ticket: Ticket & TicketEntry) {
  const worker = await ctx.store.workers.get(workerId)
  if (!worker) return fail("Log in again.")
  if (!TICKET_ANSWERS.includes(ticket.status as (typeof TICKET_ANSWERS)[number])) return fail("Choose one of the listed options.")
  const docs = await workerDocs(ctx, workerId)
  if (ticket.status === "Yes, I have it") {
    const missing = missingPhotoMessage([{ key: type, label: TICKET_LABELS[type] }], docs, workerId)
    if (missing) return fail(missing)
  }
  const built = withWorkerEntry(worker.tickets[type], ticket.status, ticket, sydneyToday(ctx.now), type)
  if (!built.ok) return fail(built.error)
  if (ticket.status !== "Yes, I have it") await deleteLicencePhotos(ctx, workerId, type, workerId, "Removed because the worker no longer holds this card.")
  else if (built.changed) await clearPhotoSchedule(ctx, workerId, type)
  worker.tickets[type] = built.ticket
  if (built.changed) {
    worker.ticketsVerified = allHeldChecked(worker)
    const note = "Ticket updated in the portal on " + sydneyToday(ctx.now) + ". Needs a new check."
    worker.notes = worker.notes ? worker.notes + "\n" + note : note
  }
  await persistWorker(ctx, worker)
  await audit(ctx, workerId, "ticket-update", type)
  return { ok: true as const }
}

export async function saveTicketAnswers(
  ctx: Ctx,
  workerId: string,
  input: {
    tickets: Partial<Record<TicketType, string | TicketEntry & { status?: string }>>
    otherTicketsHeld: string[]
    otherDetails?: Record<string, TicketEntry>
  },
) {
  const worker = await ctx.store.workers.get(workerId)
  if (!worker) return fail("Log in again.")
  const today = sydneyToday(ctx.now)
  const answers = {} as Record<TicketType, TicketEntry & { status: string }>
  for (const type of TICKET_TYPES) {
    const raw = input.tickets[type]
    const answer =
      typeof raw === "string" || !raw
        ? { status: raw || "No" }
        : { status: raw.status || "No", number: raw.number, cardNumber: raw.cardNumber, expiry: raw.expiry, issued: raw.issued, noExpiry: raw.noExpiry }
    if (!TICKET_ANSWERS.includes(answer.status as (typeof TICKET_ANSWERS)[number])) return fail("Choose one of the listed options.")
    answers[type] = answer
  }
  const held = input.otherTicketsHeld.map(String)
  if (held.some((item) => !acceptedHeldLabel(item))) return fail("Choose a ticket from the list, or type its name.")
  const statusMap = {} as Record<TicketType, string>
  for (const type of TICKET_TYPES) statusMap[type] = answers[type].status
  const docs = await workerDocs(ctx, workerId)
  const missing = missingPhotoMessage(requiredPhotoSlots({ tickets: statusMap, otherTicketsHeld: held }), docs, workerId)
  if (missing) return fail(missing)
  for (const type of TICKET_TYPES) {
    if (answers[type].status !== "Yes, I have it") continue
    const problem = ticketEntryProblem(answers[type], today, type)
    if (problem) return fail(TICKET_LABELS[type] + ": " + problem)
  }
  for (const label of held.filter(isOtherLicence)) {
    const problem = ticketEntryProblem(input.otherDetails?.[label] || {}, today, label)
    if (problem) return fail(label + ": " + problem)
  }
  let changed = false
  for (const type of TICKET_TYPES) {
    const built = withWorkerEntry(worker.tickets[type], answers[type].status, answers[type], today, type)
    if (!built.ok) return fail(built.error)
    if (answers[type].status === "Yes, I have it") {
      if (built.changed) await clearPhotoSchedule(ctx, workerId, type)
    } else if (worker.tickets[type]?.status === "Yes, I have it" || built.changed) {
      await deleteLicencePhotos(ctx, workerId, type, workerId, "Removed because the worker no longer holds this card.")
    }
    if (built.changed) changed = true
    worker.tickets[type] = built.ticket
  }
  await syncOtherLicences(ctx, worker, held)
  for (const label of held.filter(isOtherLicence)) {
    const entry = input.otherDetails?.[label] || {}
    const previous = worker.licenceChecks?.[label]
    const number = (entry.number || "").trim()
    const dates = storedTicketDates(entry, label)
    const expiry = dates.expiry
    const issued = dates.issued
    const same = previous?.checkedAt && previous.number === number && (previous.expiry || null) === expiry && (previous.issued || null) === issued
    worker.licenceChecks = {
      ...worker.licenceChecks,
      [label]: same
        ? previous
        : { number, expiry, issued },
    }
    if (!same) changed = true
  }
  if (changed) {
    worker.ticketsVerified = allHeldChecked(worker)
    const note = "Ticket updated in the portal on " + sydneyToday(ctx.now) + ". Needs a new check."
    worker.notes = worker.notes ? worker.notes + "\n" + note : note
  }
  await persistWorker(ctx, worker)
  await audit(ctx, workerId, "ticket-update", workerId)
  return { ok: true as const }
}

export async function saveOtherLicences(ctx: Ctx, workerId: string, held: string[], details: Record<string, TicketEntry> = {}) {
  const worker = await ctx.store.workers.get(workerId)
  if (!worker) return fail("Log in again.")
  const next = Array.from(new Set(held.map(String)))
  if (next.some((item) => !acceptedHeldLabel(item))) return fail("Choose a ticket from the list, or type its name.")
  const today = sydneyToday(ctx.now)
  const docs = await workerDocs(ctx, workerId)
  const previousHeld = worker.otherTicketsHeld || []
  const touched = next.filter((label) => isOtherLicence(label) && (label in details || !previousHeld.includes(label)))
  const missing = missingPhotoMessage(
    touched.map((label) => ({ key: label, label })),
    docs,
    workerId,
  )
  if (missing) return fail(missing)
  for (const label of touched) {
    const problem = ticketEntryProblem(details[label] || {}, today, label)
    if (problem) return fail(label + ": " + problem)
  }
  let changed =
    previousHeld.length !== next.length ||
    previousHeld.some((item) => !next.includes(item)) ||
    next.some((item) => !previousHeld.includes(item))
  await syncOtherLicences(ctx, worker, next)
  for (const label of touched) {
    const entry = details[label] || {}
    const previous = worker.licenceChecks?.[label]
    const number = (entry.number || "").trim()
    const dates = storedTicketDates(entry, label)
    const expiry = dates.expiry
    const issued = dates.issued
    const same = Boolean(previous?.checkedAt) && previous?.number === number && (previous?.expiry || null) === expiry && (previous?.issued || null) === issued
    worker.licenceChecks = { ...worker.licenceChecks, [label]: same && previous ? previous : { number, expiry, issued } }
    if (!same) changed = true
  }
  if (changed) worker.ticketsVerified = allHeldChecked(worker)
  await persistWorker(ctx, worker)
  await audit(ctx, workerId, "ticket-update", "other")
  return { ok: true as const }
}

export async function saveTicketPhoto(
  ctx: Ctx,
  workerId: string,
  input: { bytes: Buffer; licenceKey: string; side: PhotoSide },
) {
  if (!isPhotoLicenceKey(input.licenceKey)) return fail("Choose a ticket from the list.")
  if (input.side !== "front" && input.side !== "back") return fail("Choose the front or the back of the card.")
  if (input.bytes.length > TICKET_PHOTO_MAX_BYTES) {
    return fail("That photo is over 8 MB. Take it again a little further from the card.")
  }
  const sniffed = sniffFile(input.bytes)
  if (!sniffed || !(TICKET_PHOTO_TYPES as readonly string[]).includes(sniffed)) {
    return fail("Use a JPG, PNG or HEIC photo.")
  }
  const bytes = sniffed === "jpeg" ? stripJpegExif(input.bytes) : input.bytes
  const id = newId("doc")
  const contentType = contentTypeFor(sniffed)
  let url: string | null = null
  try {
    url = await storePrivateBlob(id, bytes, contentType)
  } catch {
    return fail("The private file store did not accept this photo. Try again, or " + contactAsk() + ".")
  }
  await deleteLicencePhotos(ctx, workerId, input.licenceKey, workerId, "Replaced by a new " + input.side + " photo.", input.side)
  await ctx.store.blobs.save({
    id,
    contentType,
    base64: url ? "" : bytes.toString("base64"),
    url: url || undefined,
  })
  await ctx.store.documents.save({
    id,
    workerId,
    kind: "ticket",
    ticketType: isTicketType(input.licenceKey) ? input.licenceKey : undefined,
    licenceKey: input.licenceKey,
    side: input.side,
    contentType,
    bytes: bytes.length,
    createdAt: ctx.now.toISOString(),
  })
  const worker = await ctx.store.workers.get(workerId)
  if (worker) {
    await clearPhotoSchedule(ctx, workerId, input.licenceKey)
    clearLicenceCheck(worker, input.licenceKey)
    worker.ticketsVerified = false
    await persistWorker(ctx, worker)
  }
  await audit(ctx, workerId, "upload-ticket-photo", id, licenceLabel(input.licenceKey) + " " + input.side)
  return { ok: true as const, id }
}

function clearLicenceCheck(worker: Worker, key: string) {
  if (isTicketType(key)) {
    const status = worker.tickets[key]?.status || "No"
    worker.tickets[key] = freshTicket(status)
    return
  }
  if (!worker.licenceChecks) return
  delete worker.licenceChecks[key]
}

function allHeldChecked(worker: Worker): boolean {
  for (const type of TICKET_TYPES) {
    if (worker.tickets[type]?.status === "Yes, I have it" && !worker.tickets[type]?.checkedAt) return false
  }
  for (const label of worker.otherTicketsHeld || []) {
    if (!isOtherLicence(label)) continue
    if (!worker.licenceChecks?.[label]?.checkedAt) return false
  }
  return true
}

async function syncOtherLicences(ctx: Ctx, worker: Worker, held: string[]) {
  const previous = worker.otherTicketsHeld || []
  for (const label of previous) {
    if (held.includes(label)) continue
    await deleteLicencePhotos(ctx, worker.id, label, worker.id, "Removed because the worker no longer holds this card.")
    if (worker.licenceChecks) delete worker.licenceChecks[label]
  }
  worker.otherTicketsHeld = held
}

async function clearPhotoSchedule(ctx: Ctx, workerId: string, licenceKey: string) {
  const docs = activeTicketPhotos(await workerDocs(ctx, workerId), workerId, licenceKey)
  for (const doc of docs) {
    if (!doc.verifiedAt && !doc.deleteBy) continue
    doc.verifiedAt = undefined
    doc.deleteBy = undefined
    await ctx.store.documents.save(doc)
  }
}

async function deleteLicencePhotos(ctx: Ctx, workerId: string, licenceKey: string, actorId: string, detail: string, side?: PhotoSide) {
  const docs = activeTicketPhotos(await workerDocs(ctx, workerId), workerId, licenceKey).filter((doc) => !side || doc.side === side)
  for (const doc of docs) {
    doc.deletedAt = ctx.now.toISOString()
    await ctx.store.documents.save(doc)
    await forgetBlob(ctx, doc.id)
    await audit(ctx, actorId, "delete-ticket-photos", doc.id, licenceLabel(licenceKey) + " " + (doc.side || "photo") + ". " + detail)
  }
}

function rememberPhotoDeletion(worker: Worker, licenceKey: string | undefined, day: string) {
  if (!licenceKey) return
  if (isTicketType(licenceKey)) {
    const ticket = worker.tickets[licenceKey]
    if (ticket && !ticket.photosDeletedAt) ticket.photosDeletedAt = day
    return
  }
  worker.licenceChecks = worker.licenceChecks || {}
  const row: LicenceCheck = worker.licenceChecks[licenceKey] || {}
  if (!row.photosDeletedAt) row.photosDeletedAt = day
  worker.licenceChecks[licenceKey] = row
}

export async function submitInduction(
  ctx: Ctx,
  workerId: string,
  input: { answers: number[]; typedName?: string; signaturePng?: string },
) {
  const worker = await ctx.store.workers.get(workerId)
  if (!worker) return fail("Log in again.")
  if (!worker.onboardingSubmitted) return fail("Finish onboarding before the induction.")
  const result = scoreAnswers(input.answers)
  await ctx.store.attempts.save({
    id: newId("att"),
    workerId,
    at: ctx.now.toISOString(),
    score: result.score,
    critical: result.critical,
    pass: result.pass,
    version: INDUCTION_VERSION,
  })
  if (!result.pass) {
    await audit(ctx, workerId, "induction-fail", workerId, result.score + "/" + QUESTIONS.length)
    return { ok: true as const, pass: false as const, needsSignature: false as const, score: result.score, critical: result.critical }
  }
  if (!input.typedName?.trim() || !input.signaturePng) {
    return { ok: true as const, pass: true as const, needsSignature: true as const, score: result.score, critical: result.critical }
  }
  if (sensitiveMessage(input.typedName)) return fail(SENSITIVE_MESSAGE)
  const today = sydneyToday(ctx.now)
  worker.inductionPassed = today
  worker.inductionScore = result.score
  worker.inductionVersion = INDUCTION_VERSION
  await ctx.store.records.save({
    id: newId("ir"),
    workerId,
    workerName: worker.name,
    score: result.score,
    critical: result.critical,
    result: "Pass",
    version: INDUCTION_VERSION,
    typedName: input.typedName.trim(),
    signaturePng: input.signaturePng,
    date: today,
  })
  await persistWorker(ctx, worker)
  await audit(ctx, workerId, "induction-pass", workerId, result.score + "/" + QUESTIONS.length)
  return { ok: true as const, pass: true as const, needsSignature: false as const, score: result.score, critical: result.critical }
}

export async function saveSiteInduction(ctx: Ctx, workerId: string, input: { name: string; done?: boolean }) {
  const worker = await ctx.store.workers.get(workerId)
  if (!worker || worker.role !== "worker") return fail("Log in again.")
  const name = input.name.trim().replace(/\s+/g, " ")
  if (!name) return fail("Enter the induction name.")
  if (name.length > 80) return fail("That name is too long.")
  if (sensitiveMessage(name)) return fail(SENSITIVE_MESSAGE)
  const list = worker.siteInductions ? [...worker.siteInductions] : []
  const index = list.findIndex((item) => item.name.toLowerCase() === name.toLowerCase())
  const doneOn = input.done ? sydneyToday(ctx.now) : undefined
  if (index >= 0) {
    if (input.done) list[index] = { ...list[index], doneOn }
  } else {
    list.push({ name, doneOn })
  }
  worker.siteInductions = list
  await persistWorker(ctx, worker)
  await audit(ctx, workerId, "site-induction", workerId, name)
  return { ok: true as const }
}

export async function listOffers(ctx: Ctx, workerId?: string) {
  const offers = await ctx.store.offers.all()
  for (const offer of offers) {
    if (offer.status === "Offered" && Date.parse(offer.expiresAt) < ctx.now.getTime()) {
      offer.status = "Expired"
      await ctx.store.offers.save(offer)
      await enqueue(ctx, "shiftOffers", offerNotionProperties(offer, "Worker"))
    }
  }
  return workerId ? offers.filter((offer) => offer.workerId === workerId) : offers
}

export async function respondToOffer(
  ctx: Ctx,
  input: { workerId: string; offerId: string; accept: boolean; reason?: string },
) {
  const offer = await ctx.store.offers.get(input.offerId)
  if (!offer || offer.workerId !== input.workerId) return fail("That offer is not on your list.")
  if (offer.status !== "Offered") return fail("This offer is already " + offer.status.toLowerCase() + ".")
  if (Date.parse(offer.expiresAt) < ctx.now.getTime()) {
    offer.status = "Expired"
    await ctx.store.offers.save(offer)
    return fail("This offer has expired. " + contactSentence() + " if you still want the shift.")
  }
  const worker = await ctx.store.workers.get(input.workerId)
  if (!worker) return fail("Log in again.")
  if (worker.status !== "Ready") return fail("Waiting for approval. We'll be in touch within one business hour, Monday to Friday, 6am–5pm (Sydney time).")
  if (!input.accept) {
    if (input.reason && sensitiveMessage(input.reason)) return fail(SENSITIVE_MESSAGE)
    offer.status = "Declined"
    offer.declineReason = input.reason || ""
    offer.respondedAt = ctx.now.toISOString()
    await ctx.store.offers.save(offer)
    await enqueue(ctx, "shiftOffers", offerNotionProperties(offer, worker.name))
    await alertMav(ctx, worker.name + " declined " + offer.placementRef, offer.suburb + " on " + formatDate(offer.shiftDate))
    await audit(ctx, worker.id, "decline-offer", offer.id)
    return { ok: true as const, status: "Declined" as const }
  }
  const check = canAcceptShift({
    tickets: asTicketInputs(worker.tickets),
    jobDate: offer.shiftDate,
    required: offer.requiredTickets,
  })
  if (!check.ok) return check
  offer.status = "Accepted"
  offer.respondedAt = ctx.now.toISOString()
  await ctx.store.offers.save(offer)
  await enqueue(ctx, "shiftOffers", offerNotionProperties(offer, worker.name))
  await alertMav(
    ctx,
    worker.name + " accepted " + offer.placementRef,
    offer.roleName + " at " + offer.suburb + " on " + formatDate(offer.shiftDate) + ".",
  )
  await audit(ctx, worker.id, "accept-offer", offer.id)
  return { ok: true as const, status: "Accepted" as const }
}

export async function submitTimesheet(
  ctx: Ctx,
  input: {
    workerId: string
    offerId: string
    workDate: string
    start: string
    finish: string
    breakMinutes: number
    breakStart?: string
    breakNote?: string
    workThrough?: string | null
    laterBreakStart?: string
    cribTaken?: boolean | null
    lafhaDays?: number
    vehicleKm?: number
    tasks?: string | string[]
    taskNote?: string
    incident: boolean
    incidentNote?: string
    workerConfirmed: boolean
    confirmUnusualHours?: boolean
    supervisorName: string
    supervisorEmail: string
    supervisorRole: string
    supervisorConfirmed: boolean
    signaturePng: string
    signedHours?: string
    /** Worker could not get a signature. The site contact confirms it on Thursday. */
    supervisorAway?: boolean
    ip?: string
    userAgent?: string
  },
) {
  const offer = await ctx.store.offers.get(input.offerId)
  if (!offer || offer.workerId !== input.workerId || offer.status !== "Accepted") {
    return fail("Choose an accepted shift first.")
  }
  if (offer.shiftDate !== input.workDate) return fail("Choose the shift for that day.")
  const today = sydneyToday(ctx.now)
  if (input.workDate > today) return fail("That date has not happened yet.")
  if (olderThanDays(input.workDate, today, 7)) return fail("Please " + contactAsk())
  const worker = await ctx.store.workers.get(input.workerId)
  if (!worker) return fail("Log in again.")
  if (worker.status !== "Ready") return fail("Waiting for approval. We'll be in touch within one business hour, Monday to Friday, 6am–5pm (Sydney time).")
  if (!onQuarterHour(input.start) || !onQuarterHour(input.finish)) {
    return fail("Use 15-minute steps for start and finish.")
  }
  const startMin = timeMinutes(input.start)
  const finishMin = timeMinutes(input.finish)
  if (startMin < 5 * 60 || startMin > 20 * 60 || finishMin < 5 * 60 || finishMin > 20 * 60) {
    return fail("Start and finish need to be between 5:00 am and 8:00 pm.")
  }
  const breakMinutes = Number(input.breakMinutes)
  const hours = paidHours(input.start, input.finish, breakMinutes)
  if (!hours.ok) return hours
  const breakProblem = breakChoiceProblem({
    start: input.start,
    finish: input.finish,
    breakMinutes,
    breakStart: input.breakStart,
    workThrough: input.workThrough,
  })
  if (breakProblem) return fail(breakProblem)
  const warnings = hoursWarnings(hours.hours)
  if (warnings.some((warning) => warning.level === "confirm") && !input.confirmUnusualHours) {
    return fail(warnings.find((warning) => warning.level === "confirm")?.message || "Confirm the times.")
  }
  if (!input.workerConfirmed) return fail("Check the hours before you hand the phone over.")
  if (typeof input.incident !== "boolean") return fail("Say whether there was an incident today.")
  if (input.incident && !input.incidentNote?.trim()) return fail("Tell us what happened.")
  const tasks = workDoneText(input.tasks, input.taskNote)
  const taskProblem = workDoneProblem(typeof input.tasks === "string" ? input.tasks : tasks)
  if (taskProblem) return fail(taskProblem)
  if (input.supervisorAway) {
    return saveAwaitingSignOff(ctx, input, offer, worker, hours.hours, warnings, tasks)
  }
  if (!input.supervisorConfirmed) return fail("The supervisor needs to tick the hours as correct.")
  const supervisorName = input.supervisorName.trim()
  if (!supervisorName) return fail("The supervisor needs to type their name.")
  const supervisorEmail = input.supervisorEmail.trim()
  const emailIssue = emailProblem(supervisorEmail, supervisorEmail, true)
  if (emailIssue) return fail(emailError(emailIssue))
  if (!SUPERVISOR_ROLES.includes(input.supervisorRole as (typeof SUPERVISOR_ROLES)[number])) {
    return fail("Choose the supervisor's role.")
  }
  if (!input.signaturePng?.startsWith("data:image/") || input.signaturePng.length > 1_500_000) {
    return fail("The supervisor needs to sign on the screen.")
  }
  const sensitive = texts([supervisorName, supervisorEmail, tasks, input.incidentNote])
  if (sensitive) return fail(sensitive)
  const existing = (await ctx.store.timesheets.all()).find(
    (sheet) => sheet.workerId === input.workerId && sheet.placementRef === offer.placementRef && sheet.workDate === input.workDate,
  )
  if (existing?.status === "Approved") {
    return fail("These hours are approved for pay. " + contactSentence() + ".")
  }
  const nextBreakStart = breakMinutes === 0 ? "" : input.breakStart?.trim() || ""
  const nextWorkThrough = breakMinutes === 0 && isWorkThroughChoice(input.workThrough) ? input.workThrough : undefined
  const stamp = hoursSignStamp({
    start: input.start,
    finish: input.finish,
    breakMinutes,
    breakStart: nextBreakStart,
    workThrough: nextWorkThrough,
  })
  const legacyStamp = input.start + "|" + input.finish + "|" + String(breakMinutes) + "|" + nextBreakStart
  if (!input.signedHours || (input.signedHours !== stamp && !( !nextWorkThrough && input.signedHours === legacyStamp))) {
    return fail("The signature does not match these hours. Sign again.")
  }
  const hoursChanged =
    !existing ||
    existing.start !== input.start ||
    existing.finish !== input.finish ||
    existing.breakMinutes !== breakMinutes ||
    (existing.breakStart || "") !== nextBreakStart ||
    (existing.workThrough || "") !== (nextWorkThrough || "")
  if (hoursChanged && existing?.signaturePng && input.signaturePng === existing.signaturePng) {
    return fail("The supervisor needs to sign these hours again.")
  }
  const week = existing?.payWeek ? { label: existing.payWeek, payDay: existing.payDay || "", afterCutoff: Boolean(existing.afterCutoff) } : payWeek(ctx.now)
  const planned = (offer.timesheetSigner || "").trim().toLowerCase()
  const sheet: Timesheet = {
    id: existing?.id || newId("ts"),
    workerId: worker.id,
    offerId: offer.id,
    placementRef: offer.placementRef,
    workDate: input.workDate,
    start: input.start,
    finish: input.finish,
    breakMinutes,
    breakStart: breakMinutes === 0 ? undefined : input.breakStart?.trim(),
    workThrough: nextWorkThrough,
    laterBreakStart: input.laterBreakStart?.trim() || undefined,
    cribTaken: existing?.cribTaken === false ? false : true,
    lafhaDays: input.lafhaDays,
    vehicleKm: input.vehicleKm,
    clientBreakRule: await clientBreakRuleForPlacement(ctx, offer.placementRef),
    totalHours: hours.hours,
    tasks,
    taskNote: undefined,
    incident: input.incident,
    incidentNote: input.incident ? input.incidentNote?.trim() : undefined,
    workerConfirmedAt: ctx.now.toISOString(),
    status: "Submitted",
    supervisorName,
    supervisorEmail,
    supervisorRole: input.supervisorRole,
    plannedSigner: offer.timesheetSigner,
    signerMismatch: Boolean(planned) && planned !== supervisorName.toLowerCase(),
    signaturePng: input.signaturePng,
    signatureIp: input.ip?.slice(0, 80),
    signatureUserAgent: input.userAgent?.slice(0, 180),
    payWeek: week.label,
    payDay: week.payDay,
    afterCutoff: week.afterCutoff,
    corrected: existing?.corrected || false,
    source: "Portal",
    workerName: worker.name,
    siteName: offer.siteName,
    suburb: offer.suburb,
  }
  await ctx.store.timesheets.save(sheet)
  await enqueue(ctx, "timesheets", timesheetNotionProperties(sheet))
  if (sheet.incident) {
    const alert = worker.name + " reported an incident on " + formatDate(sheet.workDate) + ". " + (sheet.incidentNote || "")
    try {
      if (textsOpen(ctx)) await ctx.notify.sms(adminMobile(), alert)
      await ctx.notify.email({ to: adminEmail(), subject: "Incident — " + worker.name, body: alert })
    } catch {
      // The hours are already saved. A failed alert must not hide them.
    }
  }
  await audit(ctx, worker.id, "timesheet-signed", sheet.id)
  return { ok: true as const, id: sheet.id, hours: hours.hours, warnings, status: sheet.status, afterCutoff: week.afterCutoff, payDay: week.payDay }
}

async function saveAwaitingSignOff(
  ctx: Ctx,
  input: {
    workerId: string
    workDate: string
    start: string
    finish: string
    breakMinutes: number
    breakStart?: string
    workThrough?: string | null
    laterBreakStart?: string
    cribTaken?: boolean | null
    lafhaDays?: number
    vehicleKm?: number
    incident: boolean
    incidentNote?: string
    supervisorName: string
  },
  offer: Offer,
  worker: Worker,
  totalHours: number,
  warnings: ReturnType<typeof hoursWarnings>,
  tasks: string,
) {
  const supervisorName = input.supervisorName.trim()
  if (!supervisorName) return fail("Type the supervisor's name.")
  const sensitive = texts([supervisorName, tasks, input.incidentNote])
  if (sensitive) return fail(sensitive)
  const existing = (await ctx.store.timesheets.all()).find(
    (sheet) => sheet.workerId === input.workerId && sheet.placementRef === offer.placementRef && sheet.workDate === input.workDate,
  )
  if (existing?.status === "Approved") {
    return fail("These hours are approved for pay. " + contactSentence() + ".")
  }
  const breakMinutes = Number(input.breakMinutes)
  const week = existing?.payWeek
    ? { label: existing.payWeek, payDay: existing.payDay || "", afterCutoff: Boolean(existing.afterCutoff) }
    : payWeek(ctx.now)
  const sheet: Timesheet = {
    id: existing?.id || newId("ts"),
    workerId: worker.id,
    offerId: offer.id,
    placementRef: offer.placementRef,
    workDate: input.workDate,
    start: input.start,
    finish: input.finish,
    breakMinutes,
    breakStart: breakMinutes === 0 ? undefined : input.breakStart?.trim(),
    workThrough: breakMinutes === 0 && isWorkThroughChoice(input.workThrough) ? input.workThrough : undefined,
    laterBreakStart: input.laterBreakStart?.trim() || undefined,
    cribTaken: existing?.cribTaken === false ? false : true,
    lafhaDays: input.lafhaDays,
    vehicleKm: input.vehicleKm,
    clientBreakRule: await clientBreakRuleForPlacement(ctx, offer.placementRef),
    totalHours,
    tasks,
    incident: input.incident,
    incidentNote: input.incident ? input.incidentNote?.trim() : undefined,
    workerConfirmedAt: ctx.now.toISOString(),
    status: "Awaiting sign-off",
    supervisorName,
    plannedSigner: offer.timesheetSigner,
    signerMismatch: false,
    payWeek: week.label,
    payDay: week.payDay,
    afterCutoff: week.afterCutoff,
    corrected: existing?.corrected || false,
    source: "Portal",
    workerName: worker.name,
    siteName: offer.siteName,
    suburb: offer.suburb,
  }
  await ctx.store.timesheets.save(sheet)
  await enqueue(ctx, "timesheets", timesheetNotionProperties(sheet))
  if (sheet.incident) {
    const alert = worker.name + " reported an incident on " + formatDate(sheet.workDate) + ". " + (sheet.incidentNote || "")
    try {
      if (textsOpen(ctx)) await ctx.notify.sms(adminMobile(), alert)
      await ctx.notify.email({ to: adminEmail(), subject: "Incident — " + worker.name, body: alert })
    } catch {
      // The hours are already saved. A failed alert must not hide them.
    }
  }
  await audit(ctx, worker.id, "timesheet-awaiting-sign-off", sheet.id, supervisorName)
  return { ok: true as const, id: sheet.id, hours: totalHours, warnings, status: sheet.status, afterCutoff: week.afterCutoff, payDay: week.payDay }
}

function timeMinutes(value: string) {
  const [hour, minute] = value.split(":").map(Number)
  return hour * 60 + minute
}

async function clientBreakRuleForPlacement(ctx: Ctx, placementRef: string): Promise<ClientBreakRule> {
  const placement = (await ctx.store.placements.all()).find((row) => row.placementRef === placementRef)
  if (!placement) return "none"
  const builder = await ctx.store.builders.get(placement.builderId)
  return builder?.breakRule === "auto30at8" ? "auto30at8" : "none"
}

export async function correctTimesheet(
  ctx: Ctx,
  adminId: string,
  sheetId: string,
  patch: {
    start: string
    finish: string
    breakMinutes: number
    breakStart?: string
    workThrough?: string | null
    laterBreakStart?: string
    cribTaken?: boolean | null
    lafhaDays?: number
    vehicleKm?: number
    note?: string
  },
) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const sheet = await ctx.store.timesheets.get(sheetId)
  if (!sheet || sheet.status === "Draft") return fail("Only a signed timesheet can be corrected.")
  if (sheet.invoiceDraftId) return fail("These hours are locked to a draft invoice. Void the draft before correcting them.")
  const breakMinutes = Number(patch.breakMinutes)
  const hours = paidHours(patch.start, patch.finish, breakMinutes)
  if (!hours.ok) return hours
  const breakProblem = breakChoiceProblem({
    start: patch.start,
    finish: patch.finish,
    breakMinutes,
    breakStart: patch.breakStart,
    workThrough: patch.workThrough ?? sheet.workThrough,
  })
  if (breakProblem) return fail(breakProblem)
  const nextBreakStart = breakMinutes === 0 ? "" : patch.breakStart?.trim() || ""
  const chosenThrough = patch.workThrough ?? sheet.workThrough
  const nextWorkThrough = breakMinutes === 0 && isWorkThroughChoice(chosenThrough) ? chosenThrough : undefined
  const changed =
    sheet.start !== patch.start ||
    sheet.finish !== patch.finish ||
    sheet.breakMinutes !== breakMinutes ||
    (sheet.breakStart || "") !== nextBreakStart ||
    (sheet.workThrough || "") !== (nextWorkThrough || "") ||
    sheet.cribTaken !== (patch.cribTaken ?? sheet.cribTaken) ||
    (sheet.lafhaDays || 0) !== (patch.lafhaDays ?? sheet.lafhaDays ?? 0) ||
    (sheet.vehicleKm || 0) !== (patch.vehicleKm ?? sheet.vehicleKm ?? 0)
  if (!changed) return { ok: true as const, id: sheet.id }
  const reason = patch.note?.trim() || ""
  if (!reason) return fail("Add a reason for this correction.")
  if (reason.length > 300) return fail("Keep the correction reason shorter.")
  const sensitive = texts([reason])
  if (sensitive) return fail(sensitive)
  const before = JSON.stringify({
    start: sheet.start,
    finish: sheet.finish,
    breakMinutes: sheet.breakMinutes,
    breakStart: sheet.breakStart,
    totalHours: sheet.totalHours,
    status: sheet.status,
  })
  const previous = {
    start: sheet.start,
    finish: sheet.finish,
    breakMinutes: sheet.breakMinutes,
    breakStart: sheet.breakStart,
    totalHours: sheet.totalHours,
  }
  const kept = preserveOriginalSigned(sheet)
  const next = appendCorrection(
    {
      ...kept,
      start: patch.start,
      finish: patch.finish,
      breakMinutes,
      breakStart: breakMinutes === 0 ? undefined : patch.breakStart?.trim(),
      workThrough: nextWorkThrough,
      laterBreakStart: patch.laterBreakStart?.trim() || sheet.laterBreakStart,
      cribTaken: patch.cribTaken === undefined ? sheet.cribTaken : patch.cribTaken,
      lafhaDays: patch.lafhaDays === undefined ? sheet.lafhaDays : patch.lafhaDays,
      vehicleKm: patch.vehicleKm === undefined ? sheet.vehicleKm : patch.vehicleKm,
      totalHours: hours.hours,
    },
    {
      at: ctx.now.toISOString(),
      editorId: admin.id,
      editorName: admin.name,
      reason,
      start: patch.start,
      finish: patch.finish,
      breakMinutes,
      breakStart: breakMinutes === 0 ? undefined : patch.breakStart?.trim(),
      totalHours: hours.hours,
      previous,
    },
  )
  await ctx.store.timesheets.save(next)
  await enqueue(ctx, "timesheets", timesheetNotionProperties(next))
  await audit(ctx, adminId, "timesheet-corrected", next.id, before + " " + reason)
  return { ok: true as const, id: next.id }
}

export async function approveTimesheetForPay(ctx: Ctx, adminId: string, sheetId: string) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const sheet = await ctx.store.timesheets.get(sheetId)
  if (!sheet) return fail("That timesheet is not signed.")
  if (sheet.status === "Approved") return fail("These hours are already approved for pay.")
  if (sheet.status === "Awaiting sign-off") return fail("Confirm by phone, or wait for the site to sign.")
  const phoneConfirmed = sheet.status === "Confirmed by phone"
  const adminManual = sheet.source === "admin-manual"
  if (!adminManual && !phoneConfirmed && (!sheet.signaturePng || !sheet.supervisorName || !sheet.supervisorEmail)) {
    return fail("This timesheet needs a supervisor signature first.")
  }
  if (phoneConfirmed && !sheet.supervisorName?.trim()) return fail("The supervisor's name is missing.")
  if (adminManual && !sheet.adminManualReason?.trim()) return fail("This admin-recorded timesheet is missing its reason.")
  if (sheet.rateSnapshot) return fail("These hours already have a locked rate snapshot.")
  const offer = sheet.offerId ? await ctx.store.offers.get(sheet.offerId) : null
  const placement = (await ctx.store.placements.all()).find((row) => row.placementRef === sheet.placementRef)
  const role = offer?.roleName || placement?.role || ""
  const resolved = resolveRateCard(lookupFromTimesheet(sheet, role), await ctx.store.rateCards.all(), await ctx.store.placements.all())
  if (!resolved.ok) return fail(resolved.error)
  const approvedAt = ctx.now.toISOString()
  const next = preserveOriginalSigned({
    ...sheet,
    status: "Approved",
    approvedAt,
    rateSnapshot: snapshotFromRate(resolved.rate, approvedAt),
    siteContactStatus: sheet.siteContactStatus || "pending",
  })
  await ctx.store.timesheets.save(next)
  await enqueue(ctx, "timesheets", timesheetNotionProperties(next))
  await audit(ctx, adminId, "timesheet-approved", next.id, next.rateSnapshot?.rateCardId)
  return { ok: true as const, id: next.id }
}

export async function recordSiteContactReply(
  ctx: Ctx,
  adminId: string,
  sheetId: string,
  input: { status: string; note?: string },
) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const sheet = await ctx.store.timesheets.get(sheetId)
  if (!sheet || sheet.status === "Draft") return fail("That timesheet is not ready for a site-contact reply.")
  const status = input.status.trim() as SiteContactStatus
  if (!SITE_CONTACT_STATUSES.includes(status)) return fail("Choose pending, confirmed or disputed.")
  const note = input.note?.trim() || ""
  if (note.length > 300) return fail("Keep the site-contact note shorter.")
  const sensitive = texts([note])
  if (sensitive) return fail(sensitive)
  sheet.siteContactStatus = status
  sheet.siteContactNote = note || undefined
  sheet.siteContactAt = ctx.now.toISOString()
  await ctx.store.timesheets.save(sheet)
  await audit(ctx, adminId, "timesheet-site-contact", sheet.id, status + (note ? " " + note : ""))
  return { ok: true as const, id: sheet.id }
}

export async function queryTimesheet(ctx: Ctx, adminId: string, sheetId: string, note?: string) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const sheet = await ctx.store.timesheets.get(sheetId)
  if (!sheet || sheet.status === "Draft") return fail("That timesheet is not signed.")
  if (sheet.invoiceDraftId) return fail("These hours are locked to a draft invoice. Void the draft before querying them.")
  const before = sheet.status
  sheet.status = "Queried"
  if (note?.trim()) sheet.workerNote = note.trim().slice(0, 300)
  await ctx.store.timesheets.save(sheet)
  await enqueue(ctx, "timesheets", timesheetNotionProperties(sheet))
  await audit(ctx, adminId, "timesheet-queried", sheet.id, before)
  return { ok: true as const }
}

export async function confirmTimesheetByPhone(ctx: Ctx, adminId: string, sheetId: string, note: string) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const sheet = await ctx.store.timesheets.get(sheetId)
  if (!sheet || sheet.status !== "Awaiting sign-off") return fail("Only hours waiting for sign-off can be confirmed by phone.")
  const trimmed = note.trim()
  if (!trimmed) return fail("Add a short note about the phone call.")
  if (trimmed.length > 200) return fail("Keep the note to a short line.")
  const sensitive = texts([trimmed])
  if (sensitive) return fail(sensitive)
  sheet.status = "Confirmed by phone"
  sheet.phoneConfirmNote = trimmed
  await ctx.store.timesheets.save(sheet)
  await enqueue(ctx, "timesheets", timesheetNotionProperties(sheet))
  await audit(ctx, adminId, "timesheet-confirmed-by-phone", sheet.id, trimmed)
  return { ok: true as const, id: sheet.id }
}

export async function recordMissedTimesheet(
  ctx: Ctx,
  adminId: string,
  input: {
    workerId: string
    placementRef: string
    workDate: string
    start: string
    finish: string
    breakMinutes: number
    breakStart?: string
    workThrough?: string | null
    cribTaken?: boolean | null
    lafhaDays?: number
    vehicleKm?: number
    reason: string
    tasks?: string
  },
) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const worker = await ctx.store.workers.get(input.workerId)
  if (!worker || worker.role !== "worker") return fail("Choose a worker.")
  const placementRef = input.placementRef.trim()
  const placement = (await ctx.store.placements.all()).find((row) => row.placementRef === placementRef)
  if (!placement) return fail("Choose a placement.")
  const workDate = parseCalendarDate(input.workDate)
  if (!workDate) return fail("Choose the work date.")
  const today = sydneyToday(ctx.now)
  if (workDate > today) return fail("That date has not happened yet.")
  const reason = input.reason.trim()
  if (!reason) return fail("Add a reason for recording this missed timesheet.")
  if (reason.length > 300) return fail("Keep the reason shorter.")
  const sensitive = texts([reason, input.tasks, placementRef])
  if (sensitive) return fail(sensitive)
  if (!onQuarterHour(input.start) || !onQuarterHour(input.finish)) {
    return fail("Use 15-minute steps for start and finish.")
  }
  const breakMinutes = Number(input.breakMinutes)
  const hours = paidHours(input.start, input.finish, breakMinutes)
  if (!hours.ok) return hours
  const breakProblem = breakChoiceProblem({
    start: input.start,
    finish: input.finish,
    breakMinutes,
    breakStart: input.breakStart,
    workThrough: input.workThrough,
  })
  if (breakProblem) return fail(breakProblem)
  const existing = (await ctx.store.timesheets.all()).find(
    (sheet) => sheet.workerId === worker.id && sheet.placementRef === placementRef && sheet.workDate === workDate,
  )
  if (existing) return fail("A timesheet already exists for that worker, placement and date.")
  const offer =
    (await ctx.store.offers.all()).find(
      (row) => row.workerId === worker.id && row.placementRef === placementRef && row.shiftDate === workDate,
    ) || null
  const week = weekContaining(workDate)
  const sheet: Timesheet = {
    id: newId("ts"),
    workerId: worker.id,
    offerId: offer?.id || "",
    placementRef,
    workDate,
    start: input.start,
    finish: input.finish,
    breakMinutes,
    breakStart: breakMinutes === 0 ? undefined : input.breakStart?.trim(),
    workThrough: breakMinutes === 0 && isWorkThroughChoice(input.workThrough) ? input.workThrough : undefined,
    cribTaken: true,
    lafhaDays: input.lafhaDays,
    vehicleKm: input.vehicleKm,
    clientBreakRule: await clientBreakRuleForPlacement(ctx, placementRef),
    totalHours: hours.hours,
    tasks: (input.tasks || "").trim() || "Admin recorded missed hours",
    incident: false,
    workerConfirmedAt: ctx.now.toISOString(),
    status: "Confirmed by phone",
    supervisorName: admin.name,
    phoneConfirmNote: reason,
    payWeek: week.label,
    payDay: week.payDay,
    afterCutoff: false,
    corrected: false,
    source: "admin-manual",
    workerName: worker.name,
    siteName: placement.siteName || offer?.siteName,
    suburb: placement.suburb || offer?.suburb,
    adminManualReason: reason,
    adminManualBy: admin.id,
    adminManualByName: admin.name,
    adminManualAt: ctx.now.toISOString(),
  }
  await ctx.store.timesheets.save(sheet)
  await enqueue(ctx, "timesheets", timesheetNotionProperties(sheet))
  await audit(
    ctx,
    admin.id,
    "timesheet-admin-manual",
    sheet.id,
    admin.name + " recorded missed hours for " + worker.name + " on " + workDate + ". " + reason,
  )
  return { ok: true as const, id: sheet.id, hours: hours.hours }
}

export async function chaseUnsignedShift(ctx: Ctx, adminId: string, offerId: string) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const offer = await ctx.store.offers.get(offerId)
  if (!offer || offer.status !== "Accepted") return fail("That shift is not waiting for a signature.")
  const today = sydneyToday(ctx.now)
  if (offer.shiftDate > today) return fail("That shift has not happened yet.")
  const sheets = await ctx.store.timesheets.all()
  const existing = sheets.find((sheet) => sheet.workerId === offer.workerId && sheet.offerId === offer.id)
  if (existing && timesheetCountsAsSigned(existing)) return fail("Those hours are already signed.")
  if (existing) return fail("Those hours are already saved. Open the timesheet.")
  const worker = await ctx.store.workers.get(offer.workerId)
  if (!worker || worker.role !== "worker") return fail("Worker not found.")
  const reminderId = "chase:" + offer.id + ":" + today
  if (await ctx.store.reminders.get(reminderId)) return { ok: true as const, already: true as const }
  const site = offer.siteName || offer.suburb
  const body =
    "Please log your hours for " + formatDate(offer.shiftDate) + " at " + site + " in the MS Workforce portal. They still need a signature."
  await notifyMobile(ctx, worker, body, "Hours not signed yet")
  await ctx.store.reminders.save({
    id: reminderId,
    workerId: worker.id,
    ticket: "timesheet",
    kind: "chase",
    expiry: offer.shiftDate,
    sentAt: ctx.now.toISOString(),
  })
  await audit(ctx, adminId, "timesheet-chase", offer.id)
  return { ok: true as const, already: false as const }
}

export async function createOffers(
  ctx: Ctx,
  adminId: string,
  input: {
    placementRef: string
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
    expiresHours?: number
    workerIds: string[] | "all"
  },
) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  if (texts([input.placementRef, input.suburb, input.address, input.highRisk, input.parking, input.bring])) {
    return fail(SENSITIVE_MESSAGE)
  }
  const shiftDate = parseCalendarDate(input.shiftDate)
  if (!shiftDate) return fail("Choose a shift date.")
  const workers = (await ctx.store.workers.all()).filter((worker) => worker.role === "worker")
  const chosen = input.workerIds === "all" ? workers.filter((worker) => worker.status === "Ready") : workers.filter((worker) => input.workerIds.includes(worker.id))
  if (!chosen.length) return fail("Choose at least one worker.")
  const skipped: string[] = []
  const created: string[] = []
  const hours = Math.min(Math.max(input.expiresHours || 2, 1), 72)
  for (const worker of chosen) {
    if (worker.status !== "Ready") {
      skipped.push(worker.name)
      continue
    }
    const check = canAcceptShift({
      tickets: asTicketInputs(worker.tickets),
      jobDate: shiftDate,
      required: input.requiredTickets,
    })
    if (!check.ok && check.code === "do-not-book") {
      skipped.push(worker.name)
      if (input.workerIds !== "all") return fail(worker.name + " is DO NOT BOOK. The offer was not sent.")
      continue
    }
    const offer: Offer = {
      id: newId("offer"),
      placementRef: input.placementRef.trim(),
      workerId: worker.id,
      suburb: input.suburb.trim(),
      address: input.address?.trim(),
      siteName: input.siteName?.trim(),
      siteContact: input.siteContact?.trim(),
      sitePhone: input.sitePhone ? toE164(input.sitePhone) || input.sitePhone : undefined,
      siteEmail: input.siteEmail?.trim(),
      shiftDate,
      startTime: input.startTime,
      expectedHours: Number(input.expectedHours) || 8,
      roleName: input.roleName.trim(),
      rateToWorker: input.rateToWorker.trim(),
      requiredTickets: Array.from(new Set<TicketType>(["whiteCard", ...input.requiredTickets])),
      inductionMethod: input.inductionMethod,
      inductionLink: input.inductionLink,
      signInMethod: input.signInMethod,
      highRisk: input.highRisk,
      parking: input.parking,
      bring: input.bring?.trim() || WHAT_TO_BRING,
      status: "Offered",
      expiresAt: new Date(ctx.now.getTime() + hours * 60 * 60 * 1000).toISOString(),
      sentAt: ctx.now.toISOString(),
      createdBy: admin.id,
    }
    await ctx.store.offers.save(offer)
    await enqueue(ctx, "shiftOffers", offerNotionProperties(offer, worker.name))
    try {
      await notifyMobile(
        ctx,
        worker,
        "New shift offer: " + formatDate(offer.shiftDate) + ", " + offer.suburb + ", " + offer.startTime + ", " + offer.roleName + ". Log in to the MS Workforce portal to accept or decline.",
        "New shift offer",
      )
    } catch {
      // The offer is already saved. A failed message must not hide it.
    }
    created.push(worker.name)
    await audit(ctx, admin.id, "send-offer", offer.id)
  }
  if (!created.length) {
    if (skipped.length && input.workerIds !== "all") return { ok: true as const, created, skipped }
    return fail("Nobody could be offered this shift. Check the DO NOT BOOK list.")
  }
  return { ok: true as const, created, skipped }
}

export async function markTicketChecked(
  ctx: Ctx,
  adminId: string,
  workerId: string,
  input: { licenceKey: string; number: string; expiry: string; noExpiry: boolean },
) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const worker = await ctx.store.workers.get(workerId)
  if (!worker || worker.role === "admin") return fail("Worker not found.")
  if (!isPhotoLicenceKey(input.licenceKey)) return fail("Choose a ticket from the list.")
  const number = input.number.trim()
  const numberProblem = ticketNumberProblem(number)
  if (numberProblem) return fail(numberProblem)
  let expiry: string | null = null
  if (!input.noExpiry) {
    expiry = parseCalendarDate(input.expiry)
    if (!expiry) return fail("Enter the expiry date on the card, or tick no expiry date.")
  }
  const held = isTicketType(input.licenceKey)
    ? worker.tickets[input.licenceKey]?.status === "Yes, I have it"
    : Boolean(worker.otherTicketsHeld?.includes(input.licenceKey))
  if (!held) return fail("The worker has not said they hold this card.")
  const docs = activeTicketPhotos(await workerDocs(ctx, workerId), workerId, input.licenceKey)
  const front = docs.find((doc) => doc.side === "front")
  const back = docs.find((doc) => doc.side === "back")
  const previous = isTicketType(input.licenceKey) ? worker.tickets[input.licenceKey] : worker.licenceChecks?.[input.licenceKey]
  if ((!front || !back) && !previous?.checkedAt) return fail("Both photos have to be uploaded before this can be marked checked.")
  const checkedAt = ctx.now.toISOString()
  const photosDeletedAt = front && back ? undefined : previous?.photosDeletedAt
  if (isTicketType(input.licenceKey)) {
    worker.tickets[input.licenceKey] = {
      ...worker.tickets[input.licenceKey],
      status: "Yes, I have it",
      number,
      expiry,
      checkedBy: admin.name,
      checkedAt,
      pendingCheck: false,
      photosDeletedAt,
    }
  } else {
    worker.licenceChecks = {
      ...worker.licenceChecks,
      [input.licenceKey]: { number, expiry, checkedBy: admin.name, checkedAt, photosDeletedAt },
    }
  }
  const deleteBy = new Date(ctx.now.getTime() + DOCUMENT_KEEP_MS).toISOString()
  for (const doc of [front, back]) {
    if (!doc) continue
    doc.verifiedAt = checkedAt
    doc.deleteBy = deleteBy
    await ctx.store.documents.save(doc)
  }
  if (allHeldChecked(worker)) {
    worker.ticketsVerified = true
    worker.verifiedBy = admin.name
    worker.verifiedOn = sydneyToday(ctx.now)
    if (!worker.verificationMethod) worker.verificationMethod = "Photo in portal"
  }
  await persistWorker(ctx, worker)
  await audit(
    ctx,
    adminId,
    "mark-ticket-checked",
    workerId,
    licenceLabel(input.licenceKey) + " checked by " + admin.name + ". Expiry " + (expiry || "none") + ".",
  )
  return { ok: true as const }
}

export async function flagTicketMismatch(ctx: Ctx, adminId: string, workerId: string, licenceKey: string) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const worker = await ctx.store.workers.get(workerId)
  if (!worker || worker.role === "admin") return fail("Worker not found.")
  if (!isPhotoLicenceKey(licenceKey)) return fail("Choose a ticket from the list.")
  if (isTicketType(licenceKey)) {
    const current = worker.tickets[licenceKey]
    worker.tickets[licenceKey] = {
      ...current,
      status: current?.status || "Yes, I have it",
      checkedBy: undefined,
      checkedAt: undefined,
      pendingCheck: true,
    }
  } else if (worker.licenceChecks?.[licenceKey]) {
    worker.licenceChecks[licenceKey] = { ...worker.licenceChecks[licenceKey], checkedBy: undefined, checkedAt: undefined }
  }
  worker.ticketsVerified = allHeldChecked(worker)
  await persistWorker(ctx, worker)
  await audit(ctx, adminId, "ticket-mismatch", workerId, licenceLabel(licenceKey) + " does not match the photo.")
  return { ok: true as const }
}

export async function verifyWorker(
  ctx: Ctx,
  adminId: string,
  workerId: string,
  patch: {
    verificationMethod?: string
    verifiedOn?: string
    verifiedBy?: string
    ticketsVerified?: boolean
    vevoResult?: string
    vevoCheckedOn?: string
    status?: Worker["status"]
    rightToWork?: "Yes" | "No"
  },
) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const worker = await ctx.store.workers.get(workerId)
  if (!worker || worker.role === "admin") return fail("Worker not found.")
  if (patch.verificationMethod) {
    if (!VERIFICATION_METHODS.includes(patch.verificationMethod as never)) return fail("Choose a verification method from the list.")
    worker.verificationMethod = patch.verificationMethod
  }
  if (patch.verifiedOn) {
    const verifiedOn = parseCalendarDate(patch.verifiedOn)
    if (!verifiedOn) return fail("Choose the date verified.")
    worker.verifiedOn = verifiedOn
  }
  if (patch.verifiedBy) worker.verifiedBy = patch.verifiedBy
  if (typeof patch.ticketsVerified === "boolean") worker.ticketsVerified = patch.ticketsVerified
  if (patch.rightToWork) worker.rightToWork = patch.rightToWork
  if (patch.status) {
    if (patch.status === "Inactive" && worker.status !== "Inactive") worker.inactiveOn = ctx.now.toISOString()
    if (patch.status !== "Inactive") worker.inactiveOn = undefined
    worker.status = patch.status
  }
  if (patch.vevoResult) {
    if (!VEVO_RESULTS.includes(patch.vevoResult as never)) return fail("Choose a VEVO result from the list.")
    worker.vevoResult = patch.vevoResult
    const vevoCheckedOn = patch.vevoCheckedOn ? parseCalendarDate(patch.vevoCheckedOn) : sydneyToday(ctx.now)
    if (!vevoCheckedOn) return fail("Choose the VEVO check date.")
    worker.vevoCheckedOn = vevoCheckedOn
    worker.passport = null
    if (patch.vevoResult === "No work rights") worker.rightToWork = "No"
    else worker.rightToWork = "Yes"
  }
  await persistWorker(ctx, worker)
  await audit(ctx, adminId, "verify-worker", workerId)
  return { ok: true as const }
}

export async function revealPassport(ctx: Ctx, adminId: string, workerId: string) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const worker = await ctx.store.workers.get(workerId)
  if (!worker?.passport) return fail("No passport number is stored.")
  await audit(ctx, adminId, "view-passport", workerId)
  return {
    ok: true as const,
    number: decryptString(worker.passport.ciphertext),
    country: worker.passport.country,
  }
}

export async function deleteWorkerImages(ctx: Ctx, adminId: string, workerId: string) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const worker = await ctx.store.workers.get(workerId)
  if (!worker) return fail("Worker not found.")
  const docs = (await ctx.store.documents.all()).filter((doc) => doc.workerId === workerId && !doc.deletedAt)
  const day = sydneyToday(ctx.now)
  for (const doc of docs) {
    doc.deletedAt = ctx.now.toISOString()
    await ctx.store.documents.save(doc)
    await forgetBlob(ctx, doc.id)
    if (doc.kind === "ticket") {
      rememberPhotoDeletion(worker, doc.licenceKey, day)
      await audit(ctx, adminId, "delete-ticket-photos", doc.id, "Deleted by admin before the 7 days. The number, expiry and check record are kept.")
    } else {
      await audit(ctx, adminId, "delete-document", doc.id)
    }
  }
  worker.imagesDeletedOn = day
  await persistWorker(ctx, worker)
  return { ok: true as const, removed: docs.length }
}

export async function revokeSessions(ctx: Ctx, adminId: string, workerId: string) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const sessions = (await ctx.store.sessions.all()).filter((session) => session.workerId === workerId)
  for (const session of sessions) await ctx.store.sessions.remove(session.id)
  await audit(ctx, adminId, "revoke-sessions", workerId)
  return { ok: true as const, removed: sessions.length }
}

export async function purgeDocuments(ctx: Ctx) {
  let removed = 0
  const docs = await ctx.store.documents.all()
  const touched = new Set<string>()
  const day = sydneyToday(ctx.now)
  for (const doc of docs) {
    if (doc.deletedAt || !doc.verifiedAt) continue
    if (ctx.now.getTime() - Date.parse(doc.verifiedAt) < DOCUMENT_KEEP_MS) continue
    doc.deletedAt = ctx.now.toISOString()
    await ctx.store.documents.save(doc)
    await forgetBlob(ctx, doc.id)
    removed += 1
    touched.add(doc.workerId)
    const label = doc.licenceKey ? licenceLabel(doc.licenceKey) : "stored file"
    const side = doc.side ? doc.side + " " : ""
    await audit(
      ctx,
      "cron",
      "delete-ticket-photos",
      doc.id,
      "Deleted the " + side + "photo of " + label + " 7 days after it was marked checked. The number, expiry and check record are kept.",
    )
  }
  for (const workerId of Array.from(touched)) {
    const worker = await ctx.store.workers.get(workerId)
    if (!worker) continue
    const remaining = await ctx.store.documents.all()
    const seen = new Set<string>()
    for (const doc of docs) {
      if (doc.workerId !== workerId || doc.kind !== "ticket" || !doc.licenceKey || !doc.deletedAt) continue
      if (seen.has(doc.licenceKey)) continue
      seen.add(doc.licenceKey)
      const stillThere = remaining.some(
        (item) => item.workerId === workerId && !item.deletedAt && item.kind === "ticket" && item.licenceKey === doc.licenceKey,
      )
      if (!stillThere) rememberPhotoDeletion(worker, doc.licenceKey, day)
    }
    const rest = (await ctx.store.documents.all()).filter((item) => item.workerId === workerId && !item.deletedAt)
    if (!rest.length && !worker.imagesDeletedOn) worker.imagesDeletedOn = day
    await persistWorker(ctx, worker)
  }
  return { ok: true as const, removed }
}

export async function wipePassports(ctx: Ctx) {
  let wiped = 0
  for (const worker of await ctx.store.workers.all()) {
    if (!worker.passport) continue
    if (ctx.now.getTime() - Date.parse(worker.passport.collectedAt) < PASSPORT_TTL_MS) continue
    worker.passport = null
    await persistWorker(ctx, worker)
    wiped += 1
  }
  return { ok: true as const, wiped }
}

export async function runReminders(ctx: Ctx) {
  const today = sydneyToday(ctx.now)
  const parts = sydneyParts(ctx.now)
  let sent = 0
  const offers = await ctx.store.offers.all()
  const sheets = await ctx.store.timesheets.all()
  for (const worker of await ctx.store.workers.all()) {
    if (worker.role !== "worker") continue
    const tickets = asTicketInputs(worker.tickets)
    for (const ticket of tickets) {
      if (!ticket.expiry) continue
      const days = daysBetween(today, ticket.expiry)
      const stage = dueReminderStage(days, warningWindowDays(ticket.type), [])
      if (!stage) continue
      const id = worker.id + ":" + ticket.type + ":" + ticket.expiry + ":" + stage
      if (await ctx.store.reminders.get(id)) continue
      const label = TICKET_LABELS[ticket.type]
      const body =
        stage === "0"
          ? label + " expires today. Upload the new card in the MS Workforce portal."
          : label + " expires in " + days + " days. Renew it before you are booked."
      if (textsOpen(ctx)) await ctx.notify.sms(worker.mobile, body)
      if (worker.email) await ctx.notify.email({ to: worker.email, subject: label + " expiry", body })
      await ctx.store.reminders.save({ id, workerId: worker.id, ticket: ticket.type, kind: stage, expiry: ticket.expiry, sentAt: ctx.now.toISOString() })
      sent += 1
    }
    for (const extra of heldLicenceExpiries(worker)) {
      if (!extra.expiry) continue
      const days = daysBetween(today, extra.expiry)
      const stage = dueReminderStage(days, warningWindowDays("other"), [])
      if (!stage) continue
      const id = worker.id + ":licence:" + extra.label + ":" + extra.expiry + ":" + stage
      if (await ctx.store.reminders.get(id)) continue
      const body =
        stage === "0"
          ? extra.label + " expires today. Upload the new card in the MS Workforce portal."
          : extra.label + " expires in " + days + " days. Renew it before you are booked."
      if (textsOpen(ctx)) await ctx.notify.sms(worker.mobile, body)
      if (worker.email) await ctx.notify.email({ to: worker.email, subject: extra.label + " expiry", body })
      await ctx.store.reminders.save({ id, workerId: worker.id, ticket: extra.label, kind: stage, expiry: extra.expiry, sentAt: ctx.now.toISOString() })
      sent += 1
    }
    const shiftToday = offers.find((offer) => offer.workerId === worker.id && offer.status === "Accepted" && offer.shiftDate === today && !offer.remindersOff)
    const signedToday = sheets.some((sheet) => sheet.workerId === worker.id && sheet.workDate === today && timesheetIsSigned(sheet))
    const reminder = timesheetReminder({
      now: ctx.now,
      hasShiftToday: Boolean(shiftToday),
      signedToday,
      remindersOff: false,
    })
    if (reminder) {
      const id = worker.id + ":timesheet:" + today + ":" + reminder
      if (!(await ctx.store.reminders.get(id))) {
        const body = reminder === "cutoff" ? "Cut-off is 6 pm today" : "Log today's hours before you leave site"
        await notifyMobile(ctx, worker, body, "Today's hours")
        await ctx.store.reminders.save({ id, workerId: worker.id, ticket: "timesheet", kind: reminder, expiry: today, sentAt: ctx.now.toISOString() })
        sent += 1
      }
    }
  }
  if (parts.weekday.startsWith("Thu")) {
    const closed = weekContaining(addDays(today, -1))
    const signed = sheets.filter((sheet) => includeInThursdaySiteEmail(sheet.status) && sheet.payWeek === closed.label)
    const bySite = new Map<string, typeof signed>()
    for (const sheet of signed) {
      const offer = offers.find((item) => item.id === sheet.offerId)
      if (!offer?.siteEmail) continue
      const list = bySite.get(offer.siteEmail) || []
      list.push(sheet)
      bySite.set(offer.siteEmail, list)
    }
    for (const [email, list] of Array.from(bySite.entries())) {
      const id = "summary:" + closed.label + ":" + email
      if (await ctx.store.reminders.get(id)) continue
      const lines = list.map((sheet) => siteHoursEmailLine(sheet))
      await ctx.notify.email({
        to: email,
        subject: "Hours for " + closed.label,
        body: ["MS Workforce hours for " + closed.label + ".", "", ...lines, "", "Reply within 2 business days if anything is wrong."].join("\n"),
      })
      await ctx.store.reminders.save({ id, workerId: "site", ticket: "timesheet-summary", kind: "thursday", expiry: closed.end, sentAt: ctx.now.toISOString() })
    }
  }
  if (isMondayInSydney(ctx.now)) {
    const lines: string[] = []
    const crew = (await ctx.store.workers.all()).filter((worker) => worker.role === "worker")
    for (const worker of crew) {
      const assessment = assessTickets(asTicketInputs(worker.tickets), today)
      if (assessment.badge === "ok") continue
      lines.push(worker.name + ": " + assessment.label + " — " + assessment.reasons.join("; "))
    }
    const upcoming = expiringWithinDays(expiringCredentials(crew, today), EMAIL_WINDOW_DAYS)
    const body = weeklyTicketCheckBody(lines, upcoming, siteOrigin() + EXPIRING_PAGE_PATH)
    if (body) {
      await ctx.notify.email({
        to: adminEmail(),
        subject: "Weekly ticket check",
        body,
      })
    }
  }
  return { ok: true as const, sent }
}

function flatProperties(payload: Record<string, unknown>) {
  const nested = payload.properties
  if (nested && typeof nested === "object" && !Array.isArray(nested)) return nested as Record<string, unknown>
  return payload
}

async function forgetBlob(ctx: Ctx, id: string) {
  const blob = await ctx.store.blobs.get(id)
  if (blob?.url) await deletePrivateBlob(blob.url)
  await ctx.store.blobs.remove(id)
}

export async function processOutbox(ctx: Ctx, fetchImpl?: typeof fetch) {
  if (ctx.mode === "mock") {
    const pending = (await ctx.store.outbox.all()).filter((item) => item.status === "pending")
    for (const item of pending) {
      item.status = "skipped-mock"
      await ctx.store.outbox.save(item)
    }
    void fetchImpl
    return { ok: true as const, sent: 0 }
  }
  const { notionRequest } = await import("@/lib/portal/notion/client")
  let sent = 0
  const due = (await ctx.store.outbox.all()).filter(
    (item) => item.status === "pending" && Date.parse(item.nextAttemptAt) <= ctx.now.getTime(),
  )
  for (const item of due.slice(0, 20)) {
    try {
      const database = databaseId(item.kind)
      if (!database) throw new Error("Notion database id is not set for " + item.kind)
      const properties = preferPayWeekProperty(flatProperties(item.payload))
      const formatted = toNotionProperties(properties)
      const match = notionMatch(item.kind, item.payload, properties)
      const existing = match ? await findNotionPage(database, match, fetchImpl) : null
      const written = await writeNotionProperties(formatted, async (pageProperties) => {
        const response = existing
          ? await notionRequest("/pages/" + existing, {
              method: "PATCH",
              body: JSON.stringify({ properties: pageProperties }),
              fetchImpl,
            })
          : await notionRequest("/pages", {
              method: "POST",
              body: JSON.stringify({ parent: { database_id: database }, properties: pageProperties }),
              fetchImpl,
            })
        if (response.ok) return { ok: true as const }
        return { ok: false as const, message: await notionErrorMessage(response) }
      })
      if (!written.ok) throw new Error(written.message)
      item.status = "sent"
      sent += 1
    } catch (error) {
      item.attempts += 1
      item.lastError = error instanceof Error ? error.message : "Notion write failed"
      item.nextAttemptAt = new Date(ctx.now.getTime() + Math.min(item.attempts, 6) * 60 * 1000).toISOString()
      if (item.attempts >= 8) item.status = "failed"
    }
    await ctx.store.outbox.save(item)
  }
  return { ok: true as const, sent }
}

async function notionErrorMessage(response: Response) {
  let text = ""
  try {
    text = await response.text()
  } catch {
    text = ""
  }
  const trimmed = text.trim()
  if (!trimmed) return "Notion returned " + response.status
  try {
    const body = JSON.parse(trimmed) as { message?: unknown }
    if (typeof body.message === "string" && body.message.trim()) return body.message.trim()
  } catch {
    return trimmed
  }
  return trimmed
}

function notionMatch(kind: string, payload: Record<string, unknown>, properties: Record<string, unknown>) {
  if (kind === "workers" && typeof payload.mobile === "string") {
    return { property: "Mobile", type: "phone_number" as const, value: payload.mobile }
  }
  if (kind === "shiftOffers" && typeof properties.Offer === "string") {
    return { property: "Offer", type: "title" as const, value: properties.Offer }
  }
  if (kind === "timesheets" && typeof properties.Entry === "string") {
    return { property: "Entry", type: "title" as const, value: properties.Entry }
  }
  if (kind === "placements" && typeof properties.Placement === "string") {
    return { property: "Placement", type: "title" as const, value: properties.Placement }
  }
  return null
}

async function findNotionPage(
  database: string,
  match: { property: string; type: "phone_number" | "title"; value: string },
  fetchImpl?: typeof fetch,
) {
  const { notionRequest } = await import("@/lib/portal/notion/client")
  const response = await notionRequest("/databases/" + database + "/query", {
    method: "POST",
    body: JSON.stringify({
      page_size: 1,
      filter: { property: match.property, [match.type]: { equals: match.value } },
    }),
    fetchImpl,
  })
  if (!response.ok) throw new Error("Notion lookup returned " + response.status)
  const body = (await response.json()) as { results?: { id: string }[] }
  return body.results?.[0]?.id || null
}

function databaseId(kind: string) {
  if (kind === "workers") return process.env.NOTION_WORKERS_DB
  if (kind === "shiftOffers") return process.env.NOTION_SHIFT_OFFERS_DB
  if (kind === "timesheets") return process.env.NOTION_TIMESHEETS_DB
  if (kind === "induction") return process.env.NOTION_INDUCTION_DB
  if (kind === "placements") return process.env.NOTION_PLACEMENTS_DB
  return undefined
}

export async function submitBookLabour(ctx: Ctx, input: unknown, ip: string) {
  const checked = checkBookLabour(input, ctx.now.getTime())
  if (!checked.ok) return checked
  if ("ignored" in checked) return { ok: true as const, ignored: true as const }
  const recent = (await ctx.store.outbox.all()).filter(
    (item) => item.kind === "placements" && item.payload.ip === ip && within(item.createdAt, ctx.now, BOOK_IP_WINDOW_MS),
  )
  const repeat = recent.find((item) => {
    const payload = item.payload as { properties?: Record<string, unknown> }
    return within(item.createdAt, ctx.now, BOOK_REPEAT_MS) && payload.properties && sameBookedRequest(payload.properties, checked.value)
  })
  if (repeat) return { ok: true as const, ignored: true as const }
  if (recent.length >= BOOK_IP_MAX) return fail("Too many requests from this connection. Try again later.", "rate")
  const properties = placementProperties(checked.value, newId("lr"))
  try {
    assertNotionPayloadSafe(properties)
  } catch {
    return fail("Check the form and try again.")
  }
  await enqueue(ctx, "placements", { properties, ip })
  try {
    await alertMav(ctx, "New Book labour: " + checked.value.company + " – " + checked.value.suburb, bookAlertBody(checked.value))
  } catch {
    // The request is already saved. A missing email setup must not hide that from the builder.
  }
  return { ok: true as const }
}

export function complianceFor(worker: Worker, checkDate: string) {
  return foldLicenceExpiries(assessTickets(asTicketInputs(worker.tickets), checkDate), heldLicenceExpiries(worker), checkDate)
}

export function nextExpiryFor(worker: Worker) {
  const dates: string[] = []
  const first = earliestExpiry(asTicketInputs(worker.tickets), worker.visaExpiry || null)
  if (first) dates.push(first)
  for (const extra of heldLicenceExpiries(worker)) {
    if (extra.expiry) dates.push(extra.expiry)
  }
  dates.sort()
  return dates[0] || null
}

export { addDays }

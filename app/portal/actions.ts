"use server"

import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { isMock, portalMode, siteOrigin } from "@/lib/portal/config"
import { createNotify } from "@/lib/portal/notify"
import {
  confirmAdminTotp,
  createOffers,
  deleteWorkerImages,
  requestEmailOtp,
  requestMagicLink,
  finishJoin,
  makeWorkerInvite,
  prepareJoin,
  requestOtp,
  resendJoinCode,
  renewWorkerSession,
  respondToOffer,
  revealPassport,
  revokeSessions,
  flagTicketMismatch as flagTicketMismatchRecord,
  markTicketChecked as markTicketCheckedRecord,
  saveOnboarding,
  saveMyDetails,
  saveOtherLicences,
  saveSafety,
  saveTicket,
  saveTicketAnswers,
  saveTicketPhoto,
  submitApplication,
  submitBookLabour,
  submitInduction,
  saveSiteInduction,
  approveTimesheetForPay,
  chaseUnsignedShift,
  confirmTimesheetByPhone,
  correctTimesheet,
  queryTimesheet,
  recordMissedTimesheet,
  recordSiteContactReply,
  submitTimesheet,
  verifyEmailOtp,
  verifyOtp,
  verifyWorker,
  type Ctx,
} from "@/lib/portal/services"
import {
  createBuilderLogin,
  requestBuilderEmailOtp,
  setBuilderLoginStatus,
  verifyBuilderEmailOtp,
} from "@/lib/portal/builder-auth"
import { approveHeadshot as approveHeadshotRecord, rejectHeadshot as rejectHeadshotRecord, saveHeadshot } from "@/lib/portal/headshot"
import { toE164 } from "@/lib/portal/phone"
import {
  clearJoinDraft,
  clearOtpCookie,
  clearPendingCookie,
  clearSessionCookie,
  readJoinDraft,
  readOtpCookie,
  readPendingWorkerId,
  readActor,
  readBuilderSession,
  readSession,
  requireAdmin,
  writeEmailCookie,
  writeJoinDraft,
  writeMobileCookie,
  writeOtpCookie,
  writePendingCookie,
  writeSessionCookie,
} from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"
import type { TicketEntry } from "@/lib/portal/ticket-entry"
import type { PhotoSide, Ticket, TicketType } from "@/lib/portal/types"

async function ctx(): Promise<Ctx> {
  const store = await getStore()
  const mode = portalMode()
  return { store, now: new Date(), mode, notify: createNotify(store, mode) }
}

async function ip() {
  return (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() || "local"
}

function refresh() {
  revalidatePath("/portal")
  revalidatePath("/portal/admin")
}

async function restoreDemoOtp() {
  if (!isMock()) return
  const saved = await readOtpCookie()
  if (!saved) return
  const store = await getStore()
  if (!(await store.challenges.get(saved.id))) await store.challenges.save(saved)
}

async function rememberDemoOtp(target: string) {
  if (!isMock()) return
  if (!target) return
  const latest = (await (await getStore()).challenges.all())
    .filter((item) => item.target === target && !item.consumedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))[0]
  if (latest) await writeOtpCookie(latest)
}

export async function sendLoginCode(mobile: string) {
  const result = await requestOtp(await ctx(), { mobile, ip: await ip() })
  if (result.ok) {
    await writeMobileCookie(mobile)
    await rememberDemoOtp(toE164(mobile) || "")
  }
  return result
}

export async function sendEmailLoginCode(email: string) {
  const result = await requestEmailOtp(await ctx(), { email, ip: await ip() })
  if (result.ok) {
    const target = email.trim().toLowerCase()
    await writeEmailCookie(target)
    await rememberDemoOtp(target)
  }
  return result
}

export async function renewSession() {
  const current = await readSession()
  if (!current || current.worker.role !== "worker") return { ok: true as const }
  const result = await renewWorkerSession(await ctx(), current.session.id)
  if (result.renewed) await writeSessionCookie(result.session)
  return { ok: true as const }
}

export async function checkLoginCode(mobile: string, code: string) {
  await restoreDemoOtp()
  const result = await verifyOtp(await ctx(), { mobile, code })
  if (!result.ok) {
    await rememberDemoOtp(toE164(mobile) || "")
    return result
  }
  await clearOtpCookie()
  if (result.needsTotp) {
    await writePendingCookie(result.workerId, Date.now())
    return { ok: true as const, next: "/portal/login/admin" }
  }
  await writeSessionCookie(result.session)
  await clearPendingCookie()
  refresh()
  return { ok: true as const, next: result.session.role === "admin" ? "/portal/admin" : "/portal" }
}

export async function checkEmailLoginCode(email: string, code: string) {
  await restoreDemoOtp()
  const result = await verifyEmailOtp(await ctx(), { email, code })
  if (!result.ok) {
    await rememberDemoOtp(email.trim().toLowerCase())
    return result
  }
  await clearOtpCookie()
  if (result.needsTotp) {
    await writePendingCookie(result.workerId, Date.now())
    return { ok: true as const, next: "/portal/login/admin" }
  }
  await writeSessionCookie(result.session)
  await clearPendingCookie()
  refresh()
  return { ok: true as const, next: result.session.role === "admin" ? "/portal/admin" : "/portal" }
}

export async function checkAdminCode(code: string) {
  const workerId = await readPendingWorkerId()
  if (!workerId) return { ok: false as const, error: "That login expired. Request a new code." }
  const result = await confirmAdminTotp(await ctx(), workerId, code)
  if (!result.ok) return result
  await writeSessionCookie(result.session)
  await clearPendingCookie()
  refresh()
  return { ok: true as const, next: "/portal/admin" }
}

export async function sendMagicLink(email: string, confirmEmail: string) {
  return requestMagicLink(await ctx(), { email, confirmEmail, origin: siteOrigin() })
}

export async function sendBuilderEmailLoginCode(email: string) {
  const result = await requestBuilderEmailOtp(await ctx(), { email, ip: await ip() })
  if (result.ok) {
    const target = email.trim().toLowerCase()
    await writeEmailCookie(target)
    await rememberDemoOtp(target)
  }
  return result
}

export async function checkBuilderEmailLoginCode(email: string, code: string) {
  await restoreDemoOtp()
  const result = await verifyBuilderEmailOtp(await ctx(), { email, code })
  if (!result.ok) {
    await rememberDemoOtp(email.trim().toLowerCase())
    return result
  }
  await clearOtpCookie()
  await writeSessionCookie(result.session)
  await clearPendingCookie()
  refresh()
  return { ok: true as const, next: "/portal/builder" }
}

export async function createBuilderLoginAction(input: { builderId: string; name: string; email: string }) {
  const current = await requireAdmin()
  return createBuilderLogin(await ctx(), current.worker.id, input)
}

export async function setBuilderLoginStatusAction(input: { accountId: string; status: "Active" | "Disabled" }) {
  const current = await requireAdmin()
  return setBuilderLoginStatus(await ctx(), current.worker.id, input)
}

export async function logOut() {
  const current = await readActor()
  if (current) {
    const store = await getStore()
    await store.sessions.remove(current.session.id)
  }
  await clearSessionCookie()
  await clearPendingCookie()
  refresh()
  return { ok: true as const }
}

export async function makeInviteLink(input: unknown) {
  await requireAdmin()
  const result = await makeWorkerInvite(await ctx(), input)
  if (!result.ok) return result
  return { ok: true as const, url: siteOrigin() + result.path }
}

export async function sendBookLabour(input: unknown) {
  const result = await submitBookLabour(await ctx(), input, await ip())
  return result
}

export async function sendJoinDetails(input: unknown) {
  const result = await prepareJoin(await ctx(), input, await ip())
  if (!result.ok) return result
  await writeJoinDraft(result.draft)
  await writeMobileCookie(result.draft.mobile)
  await writeEmailCookie(result.draft.email)
  await rememberDemoOtp(result.draft.email)
  return { ok: true as const, devCode: result.devCode }
}

export async function sendJoinCodeAgain() {
  const draft = await readJoinDraft()
  if (!draft) return { ok: false as const, error: "Start again. Your details have expired." }
  const result = await resendJoinCode(await ctx(), draft.email, await ip())
  if (!result.ok) return result
  await rememberDemoOtp(draft.email)
  return { ok: true as const, devCode: result.devCode }
}

export async function checkJoinCode(code: string) {
  await restoreDemoOtp()
  const draft = await readJoinDraft()
  if (!draft) return { ok: false as const, error: "Start again. Your details have expired." }
  const result = await finishJoin(await ctx(), draft, code)
  if (!result.ok) {
    await rememberDemoOtp(draft.email)
    return result
  }
  await clearOtpCookie()
  await clearJoinDraft()
  await writeSessionCookie(result.session)
  await clearPendingCookie()
  refresh()
  return { ok: true as const, next: "/portal/onboarding" }
}

export async function applyForWork(input: unknown) {
  const result = await submitApplication(await ctx(), input)
  if (result.ok) refresh()
  return result
}

export async function saveDetails(input: { suburb: string; postcode: string }) {
  const current = await readSession()
  if (!current || current.worker.role !== "worker") return { ok: false as const, error: "Log in again." }
  const result = await saveMyDetails(await ctx(), current.worker.id, input)
  if (result.ok) refresh()
  return result
}

export async function saveSafetyInfo(input: {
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
}) {
  const current = await readSession()
  if (!current || current.worker.role !== "worker") return { ok: false as const, error: "Log in again." }
  const result = await saveSafety(await ctx(), current.worker.id, input)
  if (result.ok) refresh()
  return result
}

export async function saveInduction(input: { name: string; done?: boolean }) {
  const current = await readSession()
  if (!current || current.worker.role !== "worker") return { ok: false as const, error: "Log in again." }
  const result = await saveSiteInduction(await ctx(), current.worker.id, input)
  if (result.ok) {
    revalidatePath("/portal/inductions")
    revalidatePath("/portal/me")
    revalidatePath("/portal")
  }
  return result
}

export async function saveProfile(patch: Record<string, unknown>) {
  const current = await readSession()
  if (!current) return { ok: false as const, error: "Log in again." }
  const result = await saveOnboarding(await ctx(), current.worker.id, patch)
  if (result.ok) refresh()
  return result
}

export async function updateTicket(type: TicketType, ticket: Ticket & TicketEntry) {
  const current = await readSession()
  if (!current || current.worker.role === "admin") return { ok: false as const, error: "Log in as a worker." }
  const result = await saveTicket(await ctx(), current.worker.id, type, ticket)
  if (result.ok) refresh()
  return result
}

export async function saveTicketStep(input: {
  tickets: Partial<Record<TicketType, string | (TicketEntry & { status?: string })>>
  otherTicketsHeld: string[]
  otherDetails?: Record<string, TicketEntry>
}) {
  const current = await readSession()
  if (!current || current.worker.role === "admin") return { ok: false as const, error: "Log in as a worker." }
  const result = await saveTicketAnswers(await ctx(), current.worker.id, input)
  if (result.ok) refresh()
  return result
}

export async function saveHeldLicences(otherTicketsHeld: string[], details: Record<string, TicketEntry> = {}) {
  const current = await readSession()
  if (!current || current.worker.role === "admin") return { ok: false as const, error: "Log in as a worker." }
  const result = await saveOtherLicences(await ctx(), current.worker.id, otherTicketsHeld, details)
  if (result.ok) refresh()
  return result
}

export async function uploadHeadshot(formData: FormData) {
  const current = await readSession()
  if (!current || current.worker.role !== "worker") return { ok: false as const, error: "Log in as a worker." }
  const file = formData.get("file")
  if (!(file instanceof File)) return { ok: false as const, error: "Choose a photo." }
  const result = await saveHeadshot(await ctx(), current.worker.id, {
    bytes: Buffer.from(await file.arrayBuffer()),
    consent: formData.get("consent") === "yes",
  })
  if (result.ok) refresh()
  return result
}

export async function approveHeadshot(documentId: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await approveHeadshotRecord(await ctx(), current.worker.id, documentId)
  if (result.ok) refresh()
  return result
}

export async function rejectHeadshot(documentId: string, reason: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await rejectHeadshotRecord(await ctx(), current.worker.id, documentId, reason)
  if (result.ok) refresh()
  return result
}

export async function uploadTicketPhoto(formData: FormData) {
  const current = await readSession()
  if (!current || current.worker.role === "admin") return { ok: false as const, error: "Log in as a worker." }
  const file = formData.get("file")
  if (!(file instanceof File)) return { ok: false as const, error: "Choose a photo." }
  const side = String(formData.get("side") || "")
  if (side !== "front" && side !== "back") return { ok: false as const, error: "Choose the front or the back of the card." }
  const result = await saveTicketPhoto(await ctx(), current.worker.id, {
    bytes: Buffer.from(await file.arrayBuffer()),
    licenceKey: String(formData.get("licenceKey") || ""),
    side: side as PhotoSide,
  })
  if (result.ok) refresh()
  return result
}

export async function flagTicketMismatch(input: { workerId: string; licenceKey: string }) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await flagTicketMismatchRecord(await ctx(), current.worker.id, input.workerId, input.licenceKey)
  if (result.ok) refresh()
  return result
}

export async function markTicketChecked(input: { workerId: string; licenceKey: string; number: string; expiry: string; noExpiry: boolean }) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await markTicketCheckedRecord(await ctx(), current.worker.id, input.workerId, input)
  if (result.ok) refresh()
  return result
}

export async function finishInduction(input: { answers: number[]; typedName?: string; signaturePng?: string }) {
  const current = await readSession()
  if (!current) return { ok: false as const, error: "Log in again." }
  const result = await submitInduction(await ctx(), current.worker.id, input)
  if (result.ok && result.pass && !result.needsSignature) refresh()
  return result
}

export async function answerOffer(offerId: string, accept: boolean, reason?: string) {
  const current = await readSession()
  if (!current) return { ok: false as const, error: "Log in again." }
  const result = await respondToOffer(await ctx(), { workerId: current.worker.id, offerId, accept, reason })
  if (result.ok) refresh()
  return result
}

export async function lodgeTimesheet(input: {
  offerId: string
  workDate: string
  start: string
  finish: string
  breakMinutes: number
  breakStart?: string
  workThrough?: string | null
  laterBreakStart?: string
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
  supervisorAway?: boolean
}) {
  const current = await readSession()
  if (!current) return { ok: false as const, error: "Log in again." }
  const result = await submitTimesheet(await ctx(), {
    ...input,
    workerId: current.worker.id,
    ip: await ip(),
    userAgent: (await headers()).get("user-agent") || "",
  })
  if (result.ok) refresh()
  return result
}

export async function adjustTimesheet(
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
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await correctTimesheet(await ctx(), current.worker.id, sheetId, patch)
  if (result.ok) refresh()
  return result
}

export async function approveTimesheet(sheetId: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await approveTimesheetForPay(await ctx(), current.worker.id, sheetId)
  if (result.ok) refresh()
  return result
}

export async function markTimesheetQueried(sheetId: string, note?: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await queryTimesheet(await ctx(), current.worker.id, sheetId, note)
  if (result.ok) refresh()
  return result
}

export async function confirmHoursByPhone(sheetId: string, note: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await confirmTimesheetByPhone(await ctx(), current.worker.id, sheetId, note)
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/timesheets")
    revalidatePath("/portal/timesheet/" + sheetId)
  }
  return result
}

export async function saveAdminBuilder(input: { name: string; notes?: string }) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { saveBuilder } = await import("@/lib/portal/rate-admin")
  const result = await saveBuilder(await getStore(), input)
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/rate-cards")
  }
  return result.ok ? { ok: true as const } : result
}

export async function saveAdminPlacement(input: {
  placementRef: string
  builderId: string
  role: string
  siteName?: string
  suburb?: string
  rateToClientText?: string
  rateToWorkerText?: string
}) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { savePlacement } = await import("@/lib/portal/rate-admin")
  const result = await savePlacement(await getStore(), input)
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/rate-cards")
  }
  return result.ok ? { ok: true as const } : result
}

export async function saveAdminRateCard(input: Record<string, unknown>) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { saveRateCard } = await import("@/lib/portal/rate-admin")
  const result = await saveRateCard(await getStore(), input)
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/rate-cards")
  }
  return result.ok ? { ok: true as const } : result
}

export async function saveSiteContactReply(sheetId: string, status: string, note?: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await recordSiteContactReply(await ctx(), current.worker.id, sheetId, { status, note })
  if (result.ok) {
    refresh()
    revalidatePath("/portal/timesheet/" + sheetId)
  }
  return result
}

export async function saveMissedTimesheet(input: {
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
}) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await recordMissedTimesheet(await ctx(), current.worker.id, input)
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/timesheets")
    revalidatePath("/portal/admin/timesheets/missed")
  }
  return result
}

export async function createWeekDraftInvoices(payWeek: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { createDraftInvoices } = await import("@/lib/portal/invoice-admin")
  const result = await createDraftInvoices(await getStore(), current.worker.id, payWeek, new Date())
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/invoices")
  }
  return result.ok ? { ok: true as const } : result
}

export async function createWeekPayrollExport(payWeek: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { createPayrollExport } = await import("@/lib/portal/payroll-admin")
  const result = await createPayrollExport(await getStore(), current.worker.id, payWeek, new Date())
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/payroll")
    revalidatePath("/portal/admin/reports")
  }
  return result.ok ? { ok: true as const } : result
}

export async function voidAdminPayrollExport(exportId: string, reason: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { voidPayrollExport } = await import("@/lib/portal/payroll-admin")
  const result = await voidPayrollExport(await getStore(), current.worker.id, exportId, reason, new Date())
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/payroll")
    revalidatePath("/portal/admin/reports")
  }
  return result.ok ? { ok: true as const } : result
}

export async function voidAdminDraftInvoice(draftId: string, reason: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { voidDraftInvoice } = await import("@/lib/portal/invoice-admin")
  const result = await voidDraftInvoice(await getStore(), current.worker.id, draftId, reason, new Date())
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/invoices")
    revalidatePath("/portal/admin/invoices/" + draftId)
  }
  return result.ok ? { ok: true as const } : result
}

export async function chaseUnsignedHours(offerId: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await chaseUnsignedShift(await ctx(), current.worker.id, offerId)
  if (result.ok) revalidatePath("/portal/admin/timesheets")
  return result
}

export async function sendShiftOffers(input: Parameters<typeof createOffers>[2]) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await createOffers(await ctx(), current.worker.id, input)
  if (result.ok) refresh()
  return result
}

export async function saveVerification(workerId: string, patch: Parameters<typeof verifyWorker>[3]) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await verifyWorker(await ctx(), current.worker.id, workerId, patch)
  if (result.ok) refresh()
  return result
}

export async function showPassport(workerId: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  return revealPassport(await ctx(), current.worker.id, workerId)
}

export async function removeImages(workerId: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const result = await deleteWorkerImages(await ctx(), current.worker.id, workerId)
  if (result.ok) refresh()
  return result
}

export async function signOutWorker(workerId: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  return revokeSessions(await ctx(), current.worker.id, workerId)
}

export async function markAdminInvoiceIssued(
  draftId: string,
  input: { xeroInvoiceNumber: string; issueDate: string; dueDate?: string },
) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { markInvoiceIssued } = await import("@/lib/portal/invoice-lifecycle")
  const result = await markInvoiceIssued(await getStore(), current.worker.id, draftId, input, new Date())
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/invoices")
    revalidatePath("/portal/admin/invoices/" + draftId)
    revalidatePath("/portal/builder/invoices")
  }
  return result.ok ? { ok: true as const } : result
}

export async function markAdminInvoicePaid(draftId: string, paidOn: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { markInvoicePaid } = await import("@/lib/portal/invoice-lifecycle")
  const result = await markInvoicePaid(await getStore(), current.worker.id, draftId, paidOn, new Date())
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/invoices/" + draftId)
    revalidatePath("/portal/builder/invoices")
  }
  return result.ok ? { ok: true as const } : result
}

export async function unlockAdminInvoice(draftId: string, reason: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { unlockIssuedInvoice } = await import("@/lib/portal/invoice-lifecycle")
  const result = await unlockIssuedInvoice(await getStore(), current.worker.id, draftId, reason, new Date())
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/invoices/" + draftId)
  }
  return result.ok ? { ok: true as const } : result
}

export async function resolveAdminInvoiceQuery(queryId: string) {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") return { ok: false as const, error: "Marek's login is required." }
  const { resolveInvoiceQuery } = await import("@/lib/portal/invoice-lifecycle")
  const result = await resolveInvoiceQuery(await getStore(), current.worker.id, queryId, new Date())
  if (result.ok) {
    refresh()
    revalidatePath("/portal/admin/invoices/" + result.query.invoiceId)
  }
  return result.ok ? { ok: true as const } : result
}

export async function submitBuilderInvoiceQuery(input: { invoiceId: string; note: string; lineId?: string; timesheetId?: string }) {
  const current = await readBuilderSession()
  if (!current) return { ok: false as const, error: "Builder login is required." }
  const { submitInvoiceQuery } = await import("@/lib/portal/invoice-lifecycle")
  const result = await submitInvoiceQuery(
    await getStore(),
    current.account.id,
    current.account.builderId,
    input,
    new Date(),
  )
  if (result.ok) {
    refresh()
    revalidatePath("/portal/builder/invoices/" + input.invoiceId)
    revalidatePath("/portal/admin/invoices/" + input.invoiceId)
  }
  return result.ok ? { ok: true as const } : result
}

export async function devMode() {
  return isMock()
}

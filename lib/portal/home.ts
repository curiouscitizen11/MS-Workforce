import { formatHours } from "@/lib/portal/hours"
import { datesInWeek, timesheetIsSigned, weekContaining } from "@/lib/portal/pay"

type SummaryOffer = { workerId: string; status: string; shiftDate: string }
type SummarySheet = { workerId: string; workDate: string; status: string; totalHours?: number; signaturePng?: string }

export function weekSummary(offers: SummaryOffer[], sheets: SummarySheet[], workerId: string, today: string) {
  const days = new Set(datesInWeek(weekContaining(today)))
  const shifts = offers.filter(
    (offer) => offer.workerId === workerId && days.has(offer.shiftDate) && (offer.status === "Accepted" || offer.status === "Offered"),
  )
  const hours = sheets.filter((sheet) => sheet.workerId === workerId && days.has(sheet.workDate))
  const approvedHours = hours.filter((sheet) => sheet.status === "Approved").reduce((sum, sheet) => sum + (sheet.totalHours || 0), 0)
  const unsigned = unsignedWeekDays(offers, sheets, workerId, today)
  const empty = shifts.length === 0 && hours.length === 0
  const text = empty
    ? "This week: nothing yet"
    : "This week: " + formatHours(approvedHours) + " h approved · " + (unsigned === 0 ? "all signed" : unsigned + " not signed")
  return { text, approvedHours, unsigned, empty }
}

export function waitingForApproval<T extends { role: string; status: string; onboardingSubmitted?: string; createdAt: string; updatedAt?: string }>(workers: T[]) {
  return workers
    .filter((worker) => worker.role === "worker" && worker.onboardingSubmitted && (worker.status === "Applicant" || worker.status === "Onboarding"))
    .sort((a, b) => (b.updatedAt || b.onboardingSubmitted || b.createdAt).localeCompare(a.updatedAt || a.onboardingSubmitted || a.createdAt))
}

export function offersWaiting(offers: { workerId: string; status: string }[], workerId: string) {
  return offers.filter((offer) => offer.workerId === workerId && offer.status === "Offered").length
}

export function unsignedWeekDays(
  offers: { workerId: string; status: string; shiftDate: string }[],
  sheets: { workerId: string; workDate: string; status: string; signaturePng?: string }[],
  workerId: string,
  today: string,
) {
  return datesInWeek(weekContaining(today)).filter((day) => {
    if (day > today) return false
    const worked = offers.some((offer) => offer.workerId === workerId && offer.status === "Accepted" && offer.shiftDate === day)
    if (!worked) return false
    return !sheets.some((sheet) => sheet.workerId === workerId && sheet.workDate === day && timesheetIsSigned(sheet))
  }).length
}

export function shiftsMissingSupervisorSign<T extends { id: string; workerId: string; status: string; shiftDate: string }>(
  offers: T[],
  sheets: { workerId: string; offerId?: string; workDate: string; signaturePng?: string; status?: string }[],
  workerId: string,
  today: string,
) {
  return offers.filter((offer) => {
    if (offer.workerId !== workerId || offer.status !== "Accepted" || offer.shiftDate >= today) return false
    const signed = sheets.some(
      (sheet) =>
        sheet.workerId === workerId &&
        (sheet.offerId === offer.id || (!sheet.offerId && sheet.workDate === offer.shiftDate)) &&
        timesheetIsSigned(sheet),
    )
    return !signed
  })
}

export function inductionTodoCount(
  inductionPassed: boolean,
  offers: { workerId: string; status: string; shiftDate: string; inductionLink?: string }[],
  workerId: string,
  today: string,
) {
  const sites = offers.filter(
    (offer) => offer.workerId === workerId && offer.status === "Accepted" && offer.shiftDate >= today && Boolean(offer.inductionLink),
  )
  return (inductionPassed ? 0 : 1) + sites.length
}

export function ticketActionCount(labels: string[]) {
  return new Set(labels.filter(Boolean)).size
}

export function cardsAwaitingCheck(
  workers: {
    tickets: Record<string, { status?: string; checkedAt?: string }>
    otherTicketsHeld?: string[]
    licenceChecks?: Record<string, { checkedAt?: string }>
  }[],
) {
  let count = 0
  for (const worker of workers) {
    for (const ticket of Object.values(worker.tickets)) {
      if (ticket.status === "Yes, I have it" && !ticket.checkedAt) count += 1
    }
    for (const label of worker.otherTicketsHeld || []) {
      if (label === "None of these") continue
      if (!worker.licenceChecks?.[label]?.checkedAt) count += 1
    }
  }
  return count
}

export function photosAwaitingApproval(docs: { kind: string; headshotStatus?: string; deletedAt?: string }[]) {
  return docs.filter((doc) => doc.kind === "headshot" && doc.headshotStatus === "Pending" && !doc.deletedAt).length
}

export function portalHome(role: "worker" | "admin" | "builder" | null) {
  if (role === "admin") return "/portal/admin"
  if (role === "builder") return "/portal/builder"
  if (role === "worker") return "/portal"
  return "/portal/login"
}

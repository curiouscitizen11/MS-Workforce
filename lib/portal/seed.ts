import { demoCardPng } from "@/lib/portal/demo-card"
import { addDays, addMonths, sydneyToday } from "@/lib/portal/dates"
import {
  buildInvoiceLines,
  dueDateForInvoice,
  invoiceDateForPayWeek,
  invoiceLineInputFromSheet,
  invoiceTotals,
} from "@/lib/portal/invoices"
import { payWeek, weekContaining } from "@/lib/portal/pay"
import { isNswPublicHoliday } from "@/lib/portal/public-holidays"
import { weekdayIndex } from "@/lib/portal/rate-cards"
import {
  blankTickets,
  type Builder,
  type BuilderAccount,
  type InvoiceDraft,
  type InvoiceQuery,
  type PayrollExport,
  type Offer,
  type Placement,
  type PortalDocument,
  type RateCard,
  type StoredBlob,
  type Timesheet,
  type Worker,
} from "@/lib/portal/types"

export const SEED_VERSION = 20

export const WHAT_TO_BRING =
  "Bring your own boots and hi-vis. They are checked at induction. Site-specific PPE comes from the builder or MS Workforce."

export const DEMO_SIGNATURE =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="90" viewBox="0 0 320 90"><path d="M12 58c28-36 42-8 58 2 18 12 14-30 36-28 22 2 8 40 28 36 18-4 22-40 46-24 20 14 8 32 30 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round"/><path d="M210 60c18-8 30-2 46 4" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round"/></svg>',
  )

export type SeedData = {
  version: number
  workers: Worker[]
  offers: Offer[]
  timesheets: Timesheet[]
  documents: PortalDocument[]
  blobs: StoredBlob[]
  sessions: []
  challenges: []
  magics: []
  outbox: []
  notifications: []
  audits: []
  attempts: []
  records: []
  reminders: []
  builders: Builder[]
  builderAccounts: BuilderAccount[]
  placements: Placement[]
  rateCards: RateCard[]
  invoiceDrafts: InvoiceDraft[]
  invoiceQueries: InvoiceQuery[]
  payrollExports: PayrollExport[]
}

function baseWorker(partial: Pick<Worker, "id" | "name" | "mobile" | "status"> & Partial<Worker>, nowIso: string): Worker {
  return {
    role: "worker",
    roles: [],
    whatsappOk: false,
    privacyConsent: true,
    tickets: blankTickets(),
    createdAt: nowIso,
    updatedAt: nowIso,
    ...partial,
  }
}

function lastOrdinaryWeekday(today: string): string {
  let day = addDays(today, -1)
  for (let i = 0; i < 14; i += 1) {
    const weekday = weekdayIndex(day)
    if (weekday >= 1 && weekday <= 5 && !isNswPublicHoliday(day)) return day
    day = addDays(day, -1)
  }
  return addDays(today, -1)
}

function seedMonday(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number)
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay()
  const delta = weekday === 0 ? -6 : 1 - weekday
  return addDays(isoDate, delta)
}

function rosterDemoOffers(today: string, later: string, nowIso: string): Offer[] {
  const monday = seedMonday(today)
  const shared = {
    placementRef: "P-2026-030",
    status: "Accepted" as const,
    expiresAt: later,
    sentAt: nowIso,
    respondedAt: nowIso,
    requiredTickets: ["whiteCard"] as Offer["requiredTickets"],
    startTime: "07:00",
    rateToWorker: "$42 an hour",
    createdBy: "w-mav",
  }
  const priya: Offer[] = [0, 1, 2, 3, 4, 5, 6].map((offset) => ({
    ...shared,
    id: "offer-priya-week-" + offset,
    workerId: "w-priya",
    suburb: "Parramatta",
    siteName: "Parramatta blockwork",
    shiftDate: addDays(monday, offset),
    expectedHours: 8,
    roleName: "Trade assistant",
  }))
  return [
    ...priya,
    {
      ...shared,
      id: "offer-jordan-week",
      placementRef: "P-2026-031",
      workerId: "w-jordan",
      suburb: "Artarmon",
      siteName: "Artarmon slab",
      shiftDate: monday,
      expectedHours: 8,
      roleName: "Labourer",
    },
  ]
}

export function buildSeed(now = new Date()): SeedData {
  const today = sydneyToday(now)
  const tomorrow = addDays(today, 1)
  const yesterday = addDays(today, -1)
  const nowIso = now.toISOString()
  const later = new Date(now.getTime() + 36 * 60 * 60 * 1000).toISOString()

  const mav = baseWorker(
    {
      id: "w-mav",
      role: "admin",
      name: "Marek",
      mobile: "+61400000001",
      email: "hello@msworkforce.au",
      suburb: "Northern Beaches",
      status: "Ready",
      rightToWork: "Yes",
    },
    nowIso,
  )

  const sam = baseWorker(
    {
      id: "w-sam",
      name: "Sam Lee",
      mobile: "+61400111222",
      email: "sam.lee@example.com",
      suburb: "Dee Why",
      status: "Ready",
      roles: ["General labourer"],
      experience: "Two years on residential frames and site cleans.",
      whatsappOk: true,
      rtw: "Australian citizen",
      rightToWork: "Yes",
      visaType: "Citizen",
      visaConditions: "No limit",
      transport: "Own car",
      fitness: "Yes, I can safely do these tasks",
      healthConsent: true,
      policiesAck: true,
      contractAccepted: true,
      onboardingSubmitted: addDays(today, -20),
      termsSignedOn: addDays(today, -20),
      formStatus: "Onboarding complete",
      inductionPassed: addDays(today, -20),
      inductionScore: 8,
      inductionVersion: "v1.0",
      ticketsVerified: true,
      verifiedOn: addDays(today, -2),
      verifiedBy: "Marek",
      verificationMethod: "Photo in portal",
      otherTicketsHeld: ["Forklift (LF)"],
      tickets: {
        ...blankTickets(),
        whiteCard: {
          status: "Yes, I have it",
          number: "WC-441928",
          expiry: addDays(today, 400),
          checkedBy: "Marek",
          checkedAt: addDays(today, -2) + "T00:00:00.000Z",
        },
        heights: { status: "Yes, I have it" },
        firstAid: { status: "Yes, I have it", expiry: addDays(today, 10) },
        driverLicence: { status: "Yes, I have it" },
      },
      licenceChecks: {
        "Forklift (LF)": { expiry: addDays(today, 40) },
      },
    },
    nowIso,
  )

  const alex = baseWorker(
    {
      id: "w-alex",
      name: "Alex Nguyen",
      mobile: "+61400333444",
      email: "alex.nguyen@example.com",
      suburb: "Marrickville",
      status: "Ready",
      roles: ["General labourer"],
      rightToWork: "Yes",
      ticketsVerified: true,
      tickets: { ...blankTickets(), whiteCard: { status: "No" } },
    },
    nowIso,
  )

  const priya = baseWorker(
    {
      id: "w-priya",
      name: "Priya Shah",
      mobile: "+61400555666",
      email: "priya.shah@example.com",
      suburb: "Parramatta",
      status: "Ready",
      roles: ["Trade assistant"],
      rightToWork: "Yes",
      rtw: "Visa holder",
      vevoConsent: true,
      visaSubclass: "482",
      visaType: "Student visa (subclass 500)",
      visaConditions: "48 hrs per fortnight during study terms",
      visaExpiry: addDays(today, 18),
      tickets: {
        ...blankTickets(),
        whiteCard: { status: "Yes, I have it" },
        asbestosB: { status: "No" },
        driverLicence: { status: "Yes, I have it", expiry: addDays(today, -6), checkedBy: "Marek", checkedAt: addDays(today, -2) + "T00:00:00.000Z" },
      },
    },
    nowIso,
  )

  const jordan = baseWorker(
    {
      id: "w-jordan",
      name: "Jordan Blake",
      mobile: "+61400777888",
      suburb: "Brookvale",
      status: "Ready",
      roles: ["General labourer"],
      rightToWork: "Yes",
      inductionPassed: addMonths(addDays(today, 12), -12),
      inductionScore: 8,
      inductionVersion: "v1.0",
      tickets: {
        ...blankTickets(),
        whiteCard: { status: "Yes, I have it" },
        heights: { status: "No" },
      },
    },
    nowIso,
  )

  const casey = baseWorker(
    {
      id: "w-casey",
      name: "Casey Morgan",
      mobile: "+61400999000",
      email: "casey.morgan@example.com",
      suburb: "Manly",
      status: "Applicant",
      roles: ["Site clean"],
      experience: "Keen to start. Finished school last year.",
      whatsappOk: true,
      tickets: { ...blankTickets(), whiteCard: { status: "Yes, I have it", expiry: addDays(today, 50) } },
    },
    nowIso,
  )

  const site = {
    siteName: "Brookvale frame stage",
    siteContact: "Pat Riley",
    sitePhone: "+61400222333",
    address: "12 Smith St, Brookvale NSW 2100",
    inductionMethod: "HammerTech",
    inductionLink: "https://example.com/site-induction",
    signInMethod: "HammerTech QR at the gate",
    bring: WHAT_TO_BRING,
    highRisk: "Open edges on level 2. Stay behind the rails.",
    parking: "Street parking on Smith St. Do not block the driveway.",
    usualFinish: "15:30",
    usualBreak: 30,
    timesheetSigner: "Pat Riley",
    signerRole: "Site supervisor",
    requiredTickets: ["whiteCard"] as Offer["requiredTickets"],
    expectedHours: 8,
    startTime: "07:00",
    roleName: "Labourer",
    rateToWorker: "$42 an hour",
    createdBy: "w-mav",
  }

  const offers: Offer[] = [
    {
      id: "offer-sam-open",
      placementRef: "P-2026-018",
      workerId: "w-sam",
      suburb: "Dee Why",
      shiftDate: tomorrow,
      status: "Offered",
      expiresAt: later,
      sentAt: nowIso,
      ...site,
      siteName: undefined,
      address: undefined,
      siteContact: undefined,
      sitePhone: undefined,
    },
    {
      id: "offer-sam-today",
      placementRef: "P-2026-017",
      workerId: "w-sam",
      suburb: "Brookvale",
      shiftDate: today,
      status: "Accepted",
      expiresAt: later,
      sentAt: nowIso,
      respondedAt: nowIso,
      ...site,
    },
    {
      id: "offer-sam-yest",
      placementRef: "P-2026-017",
      workerId: "w-sam",
      suburb: "Brookvale",
      shiftDate: yesterday,
      status: "Accepted",
      expiresAt: later,
      sentAt: nowIso,
      respondedAt: nowIso,
      ...site,
    },
    {
      id: "offer-alex-open",
      placementRef: "P-2026-018",
      workerId: "w-alex",
      suburb: "Dee Why",
      shiftDate: tomorrow,
      status: "Offered",
      expiresAt: later,
      sentAt: nowIso,
      requiredTickets: ["whiteCard"],
      expectedHours: 8,
      startTime: "07:00",
      roleName: "Labourer",
      rateToWorker: "$42 an hour",
      createdBy: "w-mav",
    },
    {
      id: "offer-jordan-heights",
      placementRef: "P-2026-019",
      workerId: "w-jordan",
      suburb: "Artarmon",
      shiftDate: tomorrow,
      status: "Offered",
      expiresAt: later,
      sentAt: nowIso,
      requiredTickets: ["whiteCard", "heights"],
      expectedHours: 8,
      startTime: "07:00",
      roleName: "Labourer",
      rateToWorker: "$42 an hour",
      createdBy: "w-mav",
    },
    {
      id: "offer-alex-late",
      placementRef: "P-2026-021",
      workerId: "w-alex",
      suburb: "Manly",
      siteName: "Manly fit-out",
      siteContact: "Samira Cole",
      shiftDate: addDays(today, -3),
      status: "Accepted",
      expiresAt: later,
      sentAt: nowIso,
      respondedAt: nowIso,
      requiredTickets: ["whiteCard"],
      expectedHours: 8,
      startTime: "07:00",
      roleName: "Labourer",
      rateToWorker: "$42 an hour",
      createdBy: "w-mav",
    },
    {
      id: "offer-jordan-old",
      placementRef: "P-2026-022",
      workerId: "w-jordan",
      suburb: "Artarmon",
      siteName: "Artarmon slab",
      siteContact: "Chris Hale",
      shiftDate: addDays(today, -8),
      status: "Accepted",
      expiresAt: later,
      sentAt: nowIso,
      respondedAt: nowIso,
      requiredTickets: ["whiteCard"],
      expectedHours: 8,
      startTime: "07:00",
      roleName: "Labourer",
      rateToWorker: "$42 an hour",
      createdBy: "w-mav",
    },
    {
      id: "offer-priya-away",
      placementRef: "P-2026-023",
      workerId: "w-priya",
      suburb: "Parramatta",
      siteName: "Parramatta blockwork",
      siteContact: "Nina Brooks",
      siteEmail: "site.parramatta@example.com",
      shiftDate: addDays(today, -2),
      status: "Accepted",
      expiresAt: later,
      sentAt: nowIso,
      respondedAt: nowIso,
      requiredTickets: ["whiteCard"],
      expectedHours: 8,
      startTime: "07:00",
      roleName: "Trade assistant",
      rateToWorker: "$42 an hour",
      createdBy: "w-mav",
    },
  ]

  const paid = payWeek(now)
  const awayDay = addDays(today, -2)
  const awayWeek = weekContaining(awayDay)
  const timesheets: Timesheet[] = [
    {
      id: "ts-sam-yest",
      workerId: "w-sam",
      offerId: "offer-sam-yest",
      placementRef: "P-2026-017",
      workDate: yesterday,
      start: "07:00",
      finish: "15:30",
      breakMinutes: 30,
      breakStart: "12:00",
      totalHours: 8,
      tasks: "Carrying materials",
      incident: false,
      status: "Approved",
      supervisorName: "Pat Riley",
      supervisorRole: "Site supervisor",
      plannedSigner: "Pat Riley",
      signerMismatch: false,
      signaturePng: DEMO_SIGNATURE,
      approvedAt: nowIso,
      payWeek: paid.label,
      payDay: paid.payDay,
      afterCutoff: paid.afterCutoff,
      source: "Portal",
      workerName: "Sam Lee",
      siteName: "Brookvale frame stage",
      suburb: "Brookvale",
      confirmationSentAt: nowIso,
      siteContactStatus: "pending",
      originalSigned: {
        start: "07:00",
        finish: "15:30",
        breakMinutes: 30,
        breakStart: "12:00",
        totalHours: 8,
        supervisorName: "Pat Riley",
        supervisorRole: "Site supervisor",
        signaturePng: DEMO_SIGNATURE,
        status: "Approved",
        approvedAt: nowIso,
      },
      rateSnapshot: {
        payRateUsed: 30,
        chargeRateUsed: 50,
        faresApplicable: true,
        rateSource: "placement",
        snapshotAt: nowIso,
        rateCardId: "rate-place-017",
        dailyFares: 20,
        superPercent: 12,
        workersCompPercent: 3.224,
      },
    },
    {
      id: "ts-priya-away",
      workerId: "w-priya",
      offerId: "offer-priya-away",
      placementRef: "P-2026-023",
      workDate: awayDay,
      start: "07:00",
      finish: "15:30",
      breakMinutes: 30,
      breakStart: "12:00",
      totalHours: 8,
      tasks: "Carrying materials",
      incident: false,
      status: "Awaiting sign-off",
      supervisorName: "Nina Brooks",
      source: "Portal",
      workerName: "Priya Shah",
      siteName: "Parramatta blockwork",
      suburb: "Parramatta",
      payWeek: awayWeek.label,
      payDay: awayWeek.payDay,
      afterCutoff: false,
    },
  ]

  const otDay = lastOrdinaryWeekday(today)
  const otWeek = weekContaining(otDay)
  timesheets.push({
    id: "ts-priya-ot",
    workerId: "w-priya",
    offerId: "offer-priya-week-0",
    placementRef: "P-2026-030",
    workDate: otDay,
    start: "07:00",
    finish: "17:30",
    breakMinutes: 0,
    workThrough: "voluntary",
    clientBreakRule: "none",
    cribTaken: true,
    totalHours: 10.5,
    tasks: "Carrying materials",
    incident: false,
    status: "Approved",
    supervisorName: "Nina Brooks",
    supervisorRole: "Site supervisor",
    signaturePng: DEMO_SIGNATURE,
    approvedAt: nowIso,
    payWeek: otWeek.label,
    payDay: otWeek.payDay,
    afterCutoff: false,
    source: "Portal",
    workerName: "Priya Shah",
    siteName: "Parramatta blockwork",
    suburb: "Parramatta",
    rateSnapshot: {
      payRateUsed: 32,
      chargeRateUsed: 52,
      faresApplicable: true,
      rateSource: "role-worker",
      snapshotAt: nowIso,
      rateCardId: "rate-role-trade",
      dailyFares: 20,
      superPercent: 12,
      workersCompPercent: 3.224,
    },
  })
  timesheets.push({
    id: "ts-jordan-week",
    workerId: "w-jordan",
    offerId: "offer-jordan-week",
    placementRef: "P-2026-031",
    workDate: seedMonday(today),
    start: "07:00",
    finish: "15:30",
    breakMinutes: 30,
    breakStart: "12:00",
    clientBreakRule: "auto30at8",
    totalHours: 8,
    tasks: "Carrying materials",
    incident: false,
    status: "Submitted",
    supervisorName: "Chris Hale",
    supervisorRole: "Site supervisor",
    signaturePng: DEMO_SIGNATURE,
    workerConfirmedAt: nowIso,
    payWeek: weekContaining(seedMonday(today)).label,
    payDay: weekContaining(seedMonday(today)).payDay,
    afterCutoff: false,
    source: "Portal",
    workerName: "Jordan Blake",
    siteName: "Artarmon slab",
    suburb: "Artarmon",
  })

  const frontPng = demoCardPng("front").toString("base64")
  const backPng = demoCardPng("back").toString("base64")
  const checkedAt = addDays(today, -2) + "T00:00:00.000Z"
  const photo = (
    id: string,
    licenceKey: string,
    side: "front" | "back",
    verified: boolean,
  ): PortalDocument => ({
    id,
    workerId: "w-sam",
    kind: "ticket",
    ticketType: licenceKey === "whiteCard" ? "whiteCard" : undefined,
    licenceKey,
    side,
    contentType: "image/png",
    bytes: Buffer.from(side === "front" ? frontPng : backPng, "base64").length,
    createdAt: nowIso,
    verifiedAt: verified ? checkedAt : undefined,
    deleteBy: verified ? new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000).toISOString() : undefined,
  })
  const documents: PortalDocument[] = [
    photo("doc-sam-wc-front", "whiteCard", "front", true),
    photo("doc-sam-wc-back", "whiteCard", "back", true),
    photo("doc-sam-lf-front", "Forklift (LF)", "front", false),
    photo("doc-sam-lf-back", "Forklift (LF)", "back", false),
  ]

  const blobs: StoredBlob[] = [
    { id: "doc-sam-wc-front", contentType: "image/png", base64: frontPng },
    { id: "doc-sam-wc-back", contentType: "image/png", base64: backPng },
    { id: "doc-sam-lf-front", contentType: "image/png", base64: frontPng },
    { id: "doc-sam-lf-back", contentType: "image/png", base64: backPng },
  ]

  jordan.visaType = "Working Holiday (417)"
  jordan.visaConditions = "Max 6 months with one employer"
  offers.push(...rosterDemoOffers(today, later, nowIso))

  const builders: Builder[] = [
    { id: "builder-example", name: "Example Build Co", notes: "Demo builder only.", breakRule: "none" },
    { id: "builder-harbour", name: "Harbour Homes", notes: "Second demo builder for isolation checks.", breakRule: "auto30at8" },
  ]
  const builderAccounts: BuilderAccount[] = [
    {
      id: "ba-alex-example",
      builderId: "builder-example",
      name: "Alex Chen",
      email: "alex.chen@example.com",
      status: "Active",
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: "w-mav",
    },
    {
      id: "ba-jordan-harbour",
      builderId: "builder-harbour",
      name: "Jordan Hale",
      email: "jordan.hale@example.com",
      status: "Active",
      createdAt: nowIso,
      updatedAt: nowIso,
      createdBy: "w-mav",
    },
  ]
  const placementRefs = Array.from(new Set(offers.map((offer) => offer.placementRef)))
  const harbourRefs = new Set(["P-2026-031"])
  const endedRefs = new Set(["P-2026-022"])
  const placements: Placement[] = placementRefs.map((placementRef) => {
    const offer = offers.find((row) => row.placementRef === placementRef)
    const workerIds = Array.from(new Set(offers.filter((row) => row.placementRef === placementRef).map((row) => row.workerId)))
    const ended = endedRefs.has(placementRef)
    return {
      id: "place-" + placementRef.toLowerCase(),
      placementRef,
      builderId: harbourRefs.has(placementRef) ? "builder-harbour" : "builder-example",
      role: offer?.roleName || "Labourer",
      siteName: offer?.siteName,
      suburb: offer?.suburb,
      workerIds,
      startDate: ended ? addDays(today, -20) : addDays(today, -10),
      endDate: ended ? addDays(today, -2) : undefined,
      status: ended ? "Ended" : "Active",
      rateToWorkerText: offer?.rateToWorker,
      rateToClientText: "See rate card",
    }
  })
  const invoiceDrafts: InvoiceDraft[] = []
  const priyaOt = timesheets.find((row) => row.id === "ts-priya-ot")
  if (priyaOt?.rateSnapshot) {
    const input = invoiceLineInputFromSheet(priyaOt, "Trade assistant")
    if (!("error" in input)) {
      const lines = buildInvoiceLines(input)
      if (!("error" in lines)) {
        const invoiceDate = invoiceDateForPayWeek(otWeek.end)
        const totals = invoiceTotals(lines)
        invoiceDrafts.push({
          id: "inv-example-ot",
          draftNumber: "DRAFT-" + invoiceDate.replace(/-/g, "") + "-001",
          builderId: "builder-example",
          builderName: "Example Build Co",
          payWeek: otWeek.label,
          payWeekStart: otWeek.start,
          payWeekEnd: otWeek.end,
          invoiceDate,
          dueDate: dueDateForInvoice(invoiceDate),
          lines,
          subtotal: totals.subtotal,
          gst: totals.gst,
          total: totals.total,
          builderReplyStatus: "pending",
          status: "draft",
          createdAt: nowIso,
          createdBy: "w-mav",
          createdByName: "Marek",
        })
        priyaOt.invoiceDraftId = "inv-example-ot"
      }
    }
  }
  const harbourInvoiceDate = invoiceDateForPayWeek(weekContaining(seedMonday(today)).end)
  invoiceDrafts.push({
    id: "inv-harbour-week",
    draftNumber: "DRAFT-" + harbourInvoiceDate.replace(/-/g, "") + "-901",
    builderId: "builder-harbour",
    builderName: "Harbour Homes",
    payWeek: weekContaining(seedMonday(today)).label,
    payWeekStart: weekContaining(seedMonday(today)).start,
    payWeekEnd: weekContaining(seedMonday(today)).end,
    invoiceDate: harbourInvoiceDate,
    dueDate: dueDateForInvoice(harbourInvoiceDate),
    lines: [
      {
        lineId: "ts-jordan-week:ordinary",
        kind: "ordinary",
        timesheetId: "ts-jordan-week",
        workerId: "w-jordan",
        workerName: "Jordan Blake",
        role: "Labourer",
        placementRef: "P-2026-031",
        workDate: seedMonday(today),
        start: "07:00",
        finish: "15:30",
        hoursWorked: 8,
        hoursBilled: 8,
        unitAmount: 50,
        lineAmount: 400,
        flags: [],
        provisional: false,
        minimumApplied: false,
        description: "Jordan Blake, Labourer, " + seedMonday(today) + ", 07:00–15:30",
      },
    ],
    subtotal: 400,
    gst: 40,
    total: 440,
    builderReplyStatus: "pending",
    status: "draft",
    createdAt: nowIso,
    createdBy: "w-mav",
    createdByName: "Marek",
  })

  const rateCards: RateCard[] = [
    {
      id: "rate-role-labourer",
      level: "role-worker",
      role: "Labourer",
      payRate: 30,
      chargeRate: 50,
      faresApplicable: true,
      dailyFares: 20,
      superPercent: 12,
      workersCompPercent: 3.224,
      startDate: "2026-01-01",
      agreedBy: "Marek",
      agreedOn: "2026-01-01",
    },
    {
      id: "rate-role-trade",
      level: "role-worker",
      role: "Trade assistant",
      payRate: 32,
      chargeRate: 52,
      faresApplicable: true,
      dailyFares: 20,
      superPercent: 12,
      workersCompPercent: 3.224,
      startDate: "2026-01-01",
      agreedBy: "Marek",
      agreedOn: "2026-01-01",
    },
    {
      id: "rate-client-labourer",
      level: "client",
      builderId: "builder-example",
      role: "Labourer",
      payRate: 30,
      chargeRate: 50,
      faresApplicable: true,
      dailyFares: 20,
      superPercent: 12,
      workersCompPercent: 3.224,
      startDate: "2026-01-01",
      agreedBy: "Marek",
      agreedOn: "2026-01-01",
    },
    {
      id: "rate-place-017",
      level: "placement",
      placementId: "place-p-2026-017",
      placementRef: "P-2026-017",
      builderId: "builder-example",
      role: "Labourer",
      payRate: 30,
      chargeRate: 50,
      faresApplicable: true,
      dailyFares: 20,
      saturdayChargeRate: 70,
      superPercent: 12,
      workersCompPercent: 3.224,
      startDate: "2026-01-01",
      agreedBy: "Marek",
      agreedOn: "2026-01-01",
    },
  ]

  return {
    version: SEED_VERSION,
    workers: [mav, sam, alex, priya, jordan, casey],
    offers,
    timesheets,
    documents,
    blobs,
    sessions: [],
    challenges: [],
    magics: [],
    outbox: [],
    notifications: [],
    audits: [],
    attempts: [],
    records: [],
    reminders: [],
    builders,
    builderAccounts,
    placements,
    rateCards,
    invoiceDrafts,
    invoiceQueries: [],
    payrollExports: [],
  }
}

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { dirname, join } from "path"
import { normaliseTimesheet } from "@/lib/portal/pay"
import { buildSeed, SEED_VERSION, type SeedData } from "@/lib/portal/seed"
import type {
  AuditEvent,
  Builder,
  BuilderAccount,
  InductionAttempt,
  InductionRecord,
  MagicToken,
  NotificationRecord,
  Offer,
  OtpChallenge,
  OutboxItem,
  Placement,
  PortalDocument,
  InvoiceDraft,
  InvoiceQuery,
  PayrollExport,
  RateCard,
  ReminderLog,
  Session,
  StoredBlob,
  Timesheet,
  Worker,
} from "@/lib/portal/types"

export type Repo<T extends { id: string }> = {
  all(): Promise<T[]>
  get(id: string): Promise<T | null>
  save(row: T): Promise<void>
  remove(id: string): Promise<void>
}

/** A collection whose rows belong to one worker. forWorker filters before the rows leave the store. */
export type WorkerRepo<T extends { id: string; workerId: string }> = Repo<T> & {
  forWorker(workerId: string): Promise<T[]>
}

/** A collection whose rows belong to one builder. forBuilder filters before the rows leave the store. */
export type BuilderRepo<T extends { id: string; builderId: string }> = Repo<T> & {
  forBuilder(builderId: string): Promise<T[]>
}

export type Store = {
  workers: Repo<Worker>
  offers: WorkerRepo<Offer>
  timesheets: WorkerRepo<Timesheet>
  documents: WorkerRepo<PortalDocument>
  sessions: Repo<Session>
  challenges: Repo<OtpChallenge>
  magics: Repo<MagicToken>
  outbox: Repo<OutboxItem>
  notifications: Repo<NotificationRecord>
  audits: Repo<AuditEvent>
  attempts: Repo<InductionAttempt>
  records: Repo<InductionRecord>
  reminders: Repo<ReminderLog>
  blobs: Repo<StoredBlob>
  builders: Repo<Builder>
  builderAccounts: Repo<BuilderAccount>
  placements: BuilderRepo<Placement>
  rateCards: Repo<RateCard>
  invoiceDrafts: Repo<InvoiceDraft>
  invoiceQueries: BuilderRepo<InvoiceQuery>
  payrollExports: Repo<PayrollExport>
}

const KEYS = [
  "workers",
  "offers",
  "timesheets",
  "documents",
  "sessions",
  "challenges",
  "magics",
  "outbox",
  "notifications",
  "audits",
  "attempts",
  "records",
  "reminders",
  "blobs",
  "builders",
  "builderAccounts",
  "placements",
  "rateCards",
  "invoiceDrafts",
  "invoiceQueries",
  "payrollExports",
] as const

type MemoryDb = SeedData

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function repoOf<T extends { id: string }>(rows: T[], persist: () => void): Repo<T> {
  return {
    async all() {
      return rows.map((row) => clone(row))
    },
    async get(id) {
      const found = rows.find((row) => row.id === id)
      return found ? clone(found) : null
    },
    async save(row) {
      const next = clone(row)
      const index = rows.findIndex((item) => item.id === row.id)
      if (index >= 0) rows[index] = next
      else rows.push(next)
      persist()
    },
    async remove(id) {
      const index = rows.findIndex((item) => item.id === id)
      if (index >= 0) rows.splice(index, 1)
      persist()
    },
  }
}

function workerRepo<T extends { id: string; workerId: string }>(rows: T[], persist: () => void): WorkerRepo<T> {
  const repo = repoOf(rows, persist)
  return {
    ...repo,
    async forWorker(workerId) {
      return rows.filter((row) => row.workerId === workerId).map((row) => clone(row))
    },
  }
}

function builderRepo<T extends { id: string; builderId: string }>(rows: T[], persist: () => void): BuilderRepo<T> {
  const repo = repoOf(rows, persist)
  return {
    ...repo,
    async forBuilder(builderId) {
      return rows.filter((row) => row.builderId === builderId).map((row) => clone(row))
    },
  }
}

function timesheetRepo(rows: Timesheet[], persist: () => void): WorkerRepo<Timesheet> {
  const repo = workerRepo(rows, persist)
  return {
    async all() {
      return (await repo.all()).map((row) => normaliseTimesheet(row))
    },
    async forWorker(workerId) {
      return (await repo.forWorker(workerId)).map((row) => normaliseTimesheet(row))
    },
    async get(id) {
      const row = await repo.get(id)
      return row ? normaliseTimesheet(row) : null
    },
    async save(row) {
      await repo.save(normaliseTimesheet(row))
    },
    remove(id) {
      return repo.remove(id)
    },
  }
}

function ensureCollections(db: MemoryDb) {
  for (const key of KEYS) {
    if (!Array.isArray(db[key])) db[key] = []
  }
}

function bind(db: MemoryDb, persist: () => void): Store {
  ensureCollections(db)
  return {
    workers: repoOf(db.workers, persist),
    offers: workerRepo(db.offers, persist),
    timesheets: timesheetRepo(db.timesheets, persist),
    documents: workerRepo(db.documents, persist),
    sessions: repoOf(db.sessions, persist),
    challenges: repoOf(db.challenges, persist),
    magics: repoOf(db.magics, persist),
    outbox: repoOf(db.outbox, persist),
    notifications: repoOf(db.notifications, persist),
    audits: repoOf(db.audits, persist),
    attempts: repoOf(db.attempts, persist),
    records: repoOf(db.records, persist),
    reminders: repoOf(db.reminders, persist),
    blobs: repoOf(db.blobs, persist),
    builders: repoOf(db.builders, persist),
    builderAccounts: repoOf(db.builderAccounts, persist),
    placements: builderRepo(db.placements, persist),
    rateCards: repoOf(db.rateCards, persist),
    invoiceDrafts: repoOf(db.invoiceDrafts, persist),
    invoiceQueries: builderRepo(db.invoiceQueries, persist),
    payrollExports: repoOf(db.payrollExports, persist),
  }
}

export function createMemoryStore(options?: { seed?: boolean; now?: Date; persistPath?: string | null }): Store {
  const persistPath = options?.persistPath ?? null
  let db: MemoryDb
  if (persistPath && existsSync(/* turbopackIgnore: true */ persistPath)) {
    try {
      const parsed = JSON.parse(readFileSync(/* turbopackIgnore: true */ persistPath, "utf8")) as MemoryDb
      db = parsed.version === SEED_VERSION ? parsed : buildSeed(options?.now)
    } catch {
      db = buildSeed(options?.now)
    }
  } else if (options?.seed) {
    db = buildSeed(options.now)
  } else {
    db = buildSeed(options?.now)
    for (const key of KEYS) db[key] = []
  }

  const persist = () => {
    if (!persistPath) return
    try {
      mkdirSync(dirname(persistPath), { recursive: true })
      writeFileSync(persistPath, JSON.stringify(db))
    } catch {
      // Vercel's app directory is read-only. The copy in memory still serves this instance.
    }
  }
  if (persistPath) persist()
  return bind(db, persist)
}

const globalStore = globalThis as unknown as { __mswStore?: Store }

export function resetMemoryStoreForTests() {
  delete globalStore.__mswStore
}

export async function getStore(): Promise<Store> {
  if (!globalStore.__mswStore) {
    const { portalMode } = await import("@/lib/portal/config")
    if (portalMode() === "live") {
      const databaseUrl = process.env.DATABASE_URL
      if (!databaseUrl) throw new Error("DATABASE_URL is required when the portal is live.")
      const { ensurePortalSchema } = await import("@/lib/portal/db/migrate")
      const { createPostgresStore } = await import("@/lib/portal/db/postgres")
      const { ensureAdminAccount } = await import("@/lib/portal/bootstrap")
      try {
        await ensurePortalSchema(databaseUrl)
      } catch (error) {
        const message = error instanceof Error ? error.message : "database"
        throw new Error("The portal database is not ready. " + message.replace(/postgres(?:ql)?:\/\/\S+/gi, "[redacted]"))
      }
      const store = createPostgresStore(databaseUrl)
      await ensureAdminAccount(store)
      globalStore.__mswStore = store
    } else {
      globalStore.__mswStore = createMemoryStore({
        seed: true,
        persistPath: process.env.VERCEL
          ? join(tmpdir(), "msw-portal", "portal-store.json")
          : join(process.cwd(), ".data", "portal-store.json"),
      })
    }
  }
  return globalStore.__mswStore
}

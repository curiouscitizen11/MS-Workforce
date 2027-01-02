import { BUILDER_SESSION_MS } from "@/lib/portal/config"
import { contactSentence } from "@/lib/portal/business-phone"
import { emailError, emailProblem, normaliseEmail } from "@/lib/portal/email"
import { newId } from "@/lib/portal/id"
import { sensitiveMessage } from "@/lib/portal/privacy"
import { consumeOtp, issueOtp, loginEmail, type Ctx } from "@/lib/portal/services"
import type { Store } from "@/lib/portal/store"
import type { BuilderAccount, Session } from "@/lib/portal/types"

type Err = { ok: false; error: string; code?: string }

function fail(error: string, code?: string): Err {
  return { ok: false, error, code }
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

async function findBuilderAccountsByEmail(store: Store, email: string) {
  const wanted = normaliseEmail(email)
  return (await store.builderAccounts.all()).filter((account) => account.email.toLowerCase() === wanted)
}

async function emailTakenByWorker(store: Store, email: string) {
  const wanted = normaliseEmail(email)
  return (await store.workers.all()).some((worker) => worker.email?.toLowerCase() === wanted)
}

async function deliverEmailCode(ctx: Ctx, email: string, code: string) {
  await ctx.notify.email({
    to: email,
    subject: "Your MS Workforce code",
    body: loginEmail(code),
    logBody: "Login code sent",
  })
}

async function openBuilderSession(ctx: Ctx, account: BuilderAccount): Promise<Session> {
  const session: Session = {
    id: newId("ses"),
    workerId: account.id,
    role: "builder",
    builderId: account.builderId,
    createdAt: ctx.now.toISOString(),
    expiresAt: new Date(ctx.now.getTime() + BUILDER_SESSION_MS).toISOString(),
  }
  await ctx.store.sessions.save(session)
  await audit(ctx, account.id, "builder-login", account.builderId)
  return session
}

export async function requestBuilderEmailOtp(ctx: Ctx, input: { email: string; ip: string }) {
  const problem = emailProblem(input.email, input.email, true)
  if (problem) return fail(emailError(problem))
  const email = normaliseEmail(input.email)
  const matches = await findBuilderAccountsByEmail(ctx.store, email)
  if (matches.length > 1) return fail(contactSentence() + ".")
  const account = matches[0]
  if (!account) return fail("That email is not set up for a builder login.", "unknown")
  if (account.status !== "Active") return fail("This login is turned off. " + contactSentence() + ".")
  const builder = await ctx.store.builders.get(account.builderId)
  if (!builder) return fail("This login is not linked to a builder. " + contactSentence() + ".")
  return issueOtp(ctx, email, "email", input.ip, (code) => deliverEmailCode(ctx, email, code))
}

export async function verifyBuilderEmailOtp(ctx: Ctx, input: { email: string; code: string }) {
  const problem = emailProblem(input.email, input.email, true)
  if (problem) return fail(emailError(problem))
  const email = normaliseEmail(input.email)
  const consumed = await consumeOtp(ctx, email, input.code)
  if (!consumed.ok) return consumed
  const matches = await findBuilderAccountsByEmail(ctx.store, email)
  const account = matches.length === 1 ? matches[0] : null
  if (!account || account.status !== "Active") return fail("This login is turned off. " + contactSentence() + ".")
  const builder = await ctx.store.builders.get(account.builderId)
  if (!builder) return fail("This login is not linked to a builder. " + contactSentence() + ".")
  const session = await openBuilderSession(ctx, account)
  return { ok: true as const, session, account, builder }
}

export async function createBuilderLogin(
  ctx: Ctx,
  adminId: string,
  input: { builderId: string; name: string; email: string },
) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const name = input.name.trim()
  const email = normaliseEmail(input.email)
  const builderId = input.builderId.trim()
  if (name.length < 2) return fail("Enter the contact name.")
  const problem = emailProblem(email, email, true)
  if (problem) return fail(emailError(problem))
  const sensitive = sensitiveMessage(name) || sensitiveMessage(email)
  if (sensitive) return fail(sensitive)
  const builder = await ctx.store.builders.get(builderId)
  if (!builder) return fail("Choose a builder for this login.")
  if (await emailTakenByWorker(ctx.store, email)) return fail("That email is already used by a worker or admin login.")
  const existing = await findBuilderAccountsByEmail(ctx.store, email)
  if (existing.length) return fail("That email already has a builder login.")
  const now = ctx.now.toISOString()
  const account: BuilderAccount = {
    id: newId("ba"),
    builderId: builder.id,
    name,
    email,
    status: "Active",
    createdAt: now,
    updatedAt: now,
    createdBy: adminId,
  }
  await ctx.store.builderAccounts.save(account)
  await audit(ctx, adminId, "builder-login-create", account.id, builder.id)
  return { ok: true as const, account }
}

export async function setBuilderLoginStatus(
  ctx: Ctx,
  adminId: string,
  input: { accountId: string; status: "Active" | "Disabled" },
) {
  const admin = await ctx.store.workers.get(adminId)
  if (!admin || admin.role !== "admin") return fail("Marek's login is required.")
  const account = await ctx.store.builderAccounts.get(input.accountId)
  if (!account) return fail("Builder login not found.")
  account.status = input.status
  account.updatedAt = ctx.now.toISOString()
  await ctx.store.builderAccounts.save(account)
  if (input.status === "Disabled") {
    const sessions = (await ctx.store.sessions.all()).filter((session) => session.workerId === account.id)
    for (const session of sessions) await ctx.store.sessions.remove(session.id)
  }
  await audit(ctx, adminId, input.status === "Disabled" ? "builder-login-disable" : "builder-login-enable", account.id)
  return { ok: true as const, account }
}

export async function listBuilderLogins(store: Store) {
  const [accounts, builders] = await Promise.all([store.builderAccounts.all(), store.builders.all()])
  return accounts
    .map((account) => ({
      ...account,
      builderName: builders.find((builder) => builder.id === account.builderId)?.name || "Unknown builder",
    }))
    .sort((left, right) => left.builderName.localeCompare(right.builderName) || left.name.localeCompare(right.name))
}

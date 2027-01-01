import { createHmac, timingSafeEqual } from "crypto"
import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { isMock, pending2faMs, sessionSecret } from "@/lib/portal/config"
import { getStore } from "@/lib/portal/store"
import type { Builder, BuilderAccount, OtpChallenge, Session, Worker } from "@/lib/portal/types"

export type PersonActor = { kind: "person"; session: Session; worker: Worker }
export type BuilderActor = { kind: "builder"; session: Session; account: BuilderAccount; builder: Builder }
export type PortalActor = PersonActor | BuilderActor

const COOKIE = "msw_portal"
const PENDING = "msw_admin_pending"
const OTP = "msw_demo_otp"
const MOBILE = "msw_mobile"
const EMAIL = "msw_email"
const JOIN = "msw_join"
const JOIN_MS = 30 * 60 * 1000

export type JoinDraft = {
  name: string
  mobile: string
  email: string
  suburb: string
  postcode: string
  roles: string[]
  roleLicence?: string
  experience: string
  invitedAs?: string
  exp: number
}

/**
 * Safari refuses a Secure cookie on plain HTTP, so a local production server
 * (next start) cannot sign anyone in on WebKit. Vercel sends x-forwarded-proto
 * https, and any other production host stays Secure.
 */
export function cookieIsSecure(input: { forwardedProto?: string | null; host?: string | null; production?: boolean }) {
  const host = hostname(input.host)
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return false
  const proto = (input.forwardedProto || "").split(",")[0].trim().toLowerCase()
  if (proto === "https") return true
  if (proto === "http") return false
  return input.production ?? process.env.NODE_ENV === "production"
}

function hostname(host: string | null | undefined) {
  const raw = (host || "").trim().toLowerCase()
  if (raw.startsWith("[")) {
    const end = raw.indexOf("]")
    return end > 1 ? raw.slice(1, end) : raw
  }
  return raw.split(":")[0]
}

async function cookieOptions(maxAge?: number, expires?: Date) {
  const incoming = await headers()
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: cookieIsSecure({
      forwardedProto: incoming.get("x-forwarded-proto"),
      host: incoming.get("host"),
      production: process.env.NODE_ENV === "production",
    }),
    path: "/",
    ...(maxAge !== undefined ? { maxAge } : {}),
    ...(expires ? { expires } : {}),
  }
}

function pack(value: unknown) {
  const body = Buffer.from(JSON.stringify(value)).toString("base64url")
  return body + "." + sign(body)
}

function unpack<T>(raw: string | undefined): T | null {
  if (!raw) return null
  const dot = raw.lastIndexOf(".")
  if (dot <= 0) return null
  const body = raw.slice(0, dot)
  const signature = raw.slice(dot + 1)
  if (!matches(signature, sign(body))) return null
  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T
  } catch {
    return null
  }
}

function sign(value: string) {
  return createHmac("sha256", sessionSecret()).update(value).digest("base64url")
}

function matches(left: string, right: string) {
  const a = Buffer.from(left)
  const b = Buffer.from(right)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function sessionCookieValue(session: Session) {
  return pack({
    id: session.id,
    workerId: session.workerId,
    role: session.role,
    builderId: session.builderId,
    expiresAt: session.expiresAt,
  })
}

export async function writeSessionCookie(session: Session) {
  ;(await cookies()).set(COOKIE, sessionCookieValue(session), await cookieOptions(undefined, new Date(session.expiresAt)))
}

export async function writeOtpCookie(challenge: OtpChallenge) {
  if (!isMock()) return
  ;(await cookies()).set(OTP, pack(challenge), await cookieOptions(10 * 60))
}

export async function readOtpCookie() {
  return unpack<OtpChallenge>((await cookies()).get(OTP)?.value)
}

export async function clearOtpCookie() {
  ;(await cookies()).set(OTP, "", await cookieOptions(0))
}

export async function clearSessionCookie() {
  ;(await cookies()).set(COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 })
}

export async function writeMobileCookie(mobile: string) {
  ;(await cookies()).set(MOBILE, mobile, await cookieOptions(365 * 24 * 60 * 60))
}

export async function readMobileCookie() {
  return (await cookies()).get(MOBILE)?.value || ""
}

export async function writeEmailCookie(email: string) {
  ;(await cookies()).set(EMAIL, email, await cookieOptions(365 * 24 * 60 * 60))
}

export async function readEmailCookie() {
  return (await cookies()).get(EMAIL)?.value || ""
}

export async function writeJoinDraft(draft: Omit<JoinDraft, "exp">, nowMs = Date.now()) {
  const value: JoinDraft = { ...draft, exp: nowMs + JOIN_MS }
  ;(await cookies()).set(JOIN, pack(value), await cookieOptions(JOIN_MS / 1000))
}

export async function readJoinDraft(nowMs = Date.now()) {
  const value = unpack<JoinDraft>((await cookies()).get(JOIN)?.value)
  if (!value?.mobile || !value.exp || value.exp < nowMs) return null
  return value
}

export async function clearJoinDraft() {
  ;(await cookies()).set(JOIN, "", await cookieOptions(0))
}

export async function writePendingCookie(workerId: string, nowMs: number) {
  const ttl = pending2faMs()
  const exp = Math.floor(nowMs / 1000) + ttl / 1000
  const payload = workerId + "." + exp
  ;(await cookies()).set(PENDING, payload + "." + sign(payload), await cookieOptions(ttl / 1000))
}

export async function clearPendingCookie() {
  ;(await cookies()).set(PENDING, "", { httpOnly: true, path: "/", maxAge: 0 })
}

export async function readPendingWorkerId(nowMs = Date.now()) {
  const raw = (await cookies()).get(PENDING)?.value
  if (!raw) return null
  const [workerId, exp, signature] = raw.split(".")
  if (!workerId || !exp || !signature) return null
  if (Number(exp) * 1000 < nowMs) return null
  if (!matches(signature, sign(workerId + "." + exp))) return null
  return workerId
}

async function readStoredSession(parsed: {
  id: string
  workerId: string
  role: Session["role"]
  builderId?: string
  expiresAt: string
}): Promise<Session | null> {
  if (!parsed?.id || !parsed.workerId || !parsed.expiresAt) return null
  if (Date.parse(parsed.expiresAt) < Date.now()) return null
  const store = await getStore()
  const stored = await store.sessions.get(parsed.id)
  if (!isMock()) {
    if (!stored || stored.workerId !== parsed.workerId || Date.parse(stored.expiresAt) < Date.now()) return null
  }
  if (stored && (stored.workerId !== parsed.workerId || stored.role !== parsed.role)) return null
  const session = stored || {
    id: parsed.id,
    workerId: parsed.workerId,
    role: parsed.role,
    builderId: parsed.builderId,
    createdAt: parsed.expiresAt,
    expiresAt: parsed.expiresAt,
  }
  if (session.workerId !== parsed.workerId) return null
  if (parsed.role && session.role !== parsed.role) return null
  return session
}

export async function readActor(): Promise<PortalActor | null> {
  const parsed = unpack<{
    id: string
    workerId: string
    role: Session["role"]
    builderId?: string
    expiresAt: string
  }>((await cookies()).get(COOKIE)?.value)
  if (!parsed) return null
  const session = await readStoredSession(parsed)
  if (!session) return null
  const store = await getStore()
  if (session.role === "builder") {
    if (parsed.role !== "builder") return null
    const account = await store.builderAccounts.get(session.workerId)
    if (!account || account.status !== "Active") return null
    const builder = await store.builders.get(account.builderId)
    if (!builder) return null
    if (!session.builderId || session.builderId !== account.builderId) return null
    return {
      kind: "builder",
      session: { ...session, role: "builder", builderId: account.builderId },
      account,
      builder,
    }
  }
  const worker = await store.workers.get(session.workerId)
  if (!worker || worker.status === "Inactive" || worker.role !== session.role) return null
  return { kind: "person", session: { ...session, role: worker.role }, worker }
}

export async function readSession(): Promise<{ session: Session; worker: Worker } | null> {
  const actor = await readActor()
  if (!actor || actor.kind !== "person") return null
  return { session: actor.session, worker: actor.worker }
}

export async function readBuilderSession(): Promise<BuilderActor | null> {
  const actor = await readActor()
  if (!actor || actor.kind !== "builder") return null
  return actor
}

/**
 * Signed-out visits to the portal home. Uses the same cookie check as readSession,
 * before any database lookup, so the request can redirect before the Loading screen.
 * Returns null when the visitor may stay (a current cookie, or any other path).
 */
export function portalHomeLoginRedirect(pathname: string, sessionCookie: string | undefined, now = Date.now()): "/portal/login" | null {
  if (pathname !== "/portal" && pathname !== "/portal/") return null
  if (sessionCookieLooksCurrent(sessionCookie, now)) return null
  return "/portal/login"
}

/**
 * Signed-out visits to the admin desk. Same cookie check as the portal home,
 * so the request can redirect before the Loading screen. Page-level
 * requireAdmin still runs for anyone who has a current-looking cookie.
 * Destination matches requireUser: /portal/login, not the authenticator step.
 */
export function portalAdminLoginRedirect(pathname: string, sessionCookie: string | undefined, now = Date.now()): "/portal/login" | null {
  if (pathname !== "/portal/admin" && pathname !== "/portal/admin/" && !pathname.startsWith("/portal/admin/")) return null
  if (sessionCookieLooksCurrent(sessionCookie, now)) return null
  return "/portal/login"
}

/**
 * Signed-out visits to the builder home. Page-level requireBuilder still
 * runs for anyone who has a current-looking cookie.
 */
export function portalBuilderLoginRedirect(
  pathname: string,
  sessionCookie: string | undefined,
  now = Date.now(),
): "/portal/builder/login" | null {
  if (pathname === "/portal/builder/login" || pathname === "/portal/builder/login/") return null
  if (pathname !== "/portal/builder" && pathname !== "/portal/builder/" && !pathname.startsWith("/portal/builder/")) return null
  if (sessionCookieLooksCurrent(sessionCookie, now)) return null
  return "/portal/builder/login"
}

function sessionCookieLooksCurrent(sessionCookie: string | undefined, now: number) {
  const parsed = unpack<{ id: string; workerId: string; expiresAt: string }>(sessionCookie)
  return Boolean(parsed?.id && parsed.workerId && parsed.expiresAt && Date.parse(parsed.expiresAt) >= now)
}

export async function requireUser() {
  const actor = await readActor()
  if (!actor) redirect("/portal/login")
  if (actor.kind === "builder") redirect("/portal/builder")
  return { session: actor.session, worker: actor.worker }
}

export async function requireAdmin() {
  const current = await requireUser()
  if (current.worker.role !== "admin") redirect("/portal")
  return current
}

export async function requireBuilder() {
  const actor = await readActor()
  if (!actor) redirect("/portal/builder/login")
  if (actor.kind !== "builder") redirect(actor.worker.role === "admin" ? "/portal/admin" : "/portal")
  return actor
}

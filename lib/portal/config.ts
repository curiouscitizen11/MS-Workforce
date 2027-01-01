export function portalMode(): "mock" | "live" {
  // Live only when this is exactly "live". A blank value, "mock", or any other
  // word stays in the demo, even if the database and Notion keys are set.
  if (process.env.PORTAL_MODE === "live") return "live"
  return "mock"
}

export function isMock(): boolean {
  return portalMode() === "mock"
}

function secret(name: string, mockFallback: string): string {
  const value = process.env[name]
  if (value) return value
  if (isMock()) return mockFallback
  throw new Error(name + " is required when the portal is live.")
}

export function sessionSecret(): string {
  return secret("PORTAL_SESSION_SECRET", "mock-only-session-secret")
}

export function signingSecret(): string {
  return secret("PORTAL_SIGNING_SECRET", "mock-only-signing-secret")
}

export function adminTotpSecret(): string {
  return secret("ADMIN_TOTP_SECRET", "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ")
}

export function adminEmail(): string {
  return process.env.ADMIN_EMAIL || "hello@msworkforce.au"
}

export function adminMobile(): string {
  return process.env.ADMIN_MOBILE || "+61400000001"
}

export function siteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "")
}

export const OTP_TTL_MS = 10 * 60 * 1000
export const OTP_LOCK_MS = 15 * 60 * 1000
export const OTP_MAX_ATTEMPTS = 5
export const OTP_MAX_SENDS = 3
export const OTP_SEND_WINDOW_MS = 15 * 60 * 1000
export const OTP_IP_MAX = 20
export const OTP_IP_WINDOW_MS = 60 * 60 * 1000
export const WORKER_SESSION_MS = 30 * 24 * 60 * 60 * 1000
export const ADMIN_SESSION_MS = 12 * 60 * 60 * 1000
export const BUILDER_SESSION_MS = 12 * 60 * 60 * 1000
export const MAGIC_TTL_MS = 30 * 60 * 1000
export const PENDING_2FA_MS = 5 * 60 * 1000

/** Demo admin codes stay valid long enough for a full local browser suite. Live stays at 5 minutes. */
export function pending2faMs() {
  return isMock() ? 30 * 60 * 1000 : PENDING_2FA_MS
}
export const PASSPORT_TTL_MS = 14 * 24 * 60 * 60 * 1000
export const DOCUMENT_KEEP_MS = 7 * 24 * 60 * 60 * 1000
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024

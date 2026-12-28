/**
 * Browser safety headers for the public site and the portal.
 *
 * Public pages are statically generated, so a per-request nonce would force
 * every page to render on demand. Next.js documents a static CSP in
 * next.config for that case. Inline scripts and styles stay allowed because
 * Next.js injects them; everything else is limited to this site, plus the
 * Vercel preview toolbar on preview deployments.
 */

const isDev = process.env.NODE_ENV === "development"
const previewToolbar = process.env.VERCEL_ENV === "preview"

function joinSources(values) {
  return values.filter(Boolean).join(" ")
}

export function contentSecurityPolicy({
  preview = previewToolbar,
  development = isDev,
} = {}) {
  const vercelLive = preview ? "https://vercel.live" : ""
  const vercelCom = preview ? "https://vercel.com" : ""
  const vercelAssets = preview ? "https://assets.vercel.com" : ""
  const pusher = preview ? "wss://ws-us3.pusher.com" : ""

  const directives = [
    "default-src 'self'",
    "script-src " + joinSources(["'self'", "'unsafe-inline'", development ? "'unsafe-eval'" : "", vercelLive]),
    "style-src " + joinSources(["'self'", "'unsafe-inline'", vercelLive]),
    "img-src " + joinSources(["'self'", "blob:", "data:", vercelLive, vercelCom]),
    "font-src " + joinSources(["'self'", vercelLive, vercelAssets]),
    "connect-src " + joinSources(["'self'", development ? "ws:" : "", development ? "wss:" : "", vercelLive, pusher]),
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src " + (vercelLive || "'none'"),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ]

  // Do not add upgrade-insecure-requests. Local production checks and CI run on
  // plain HTTP, and WebKit then tries HTTPS and cannot load scripts or submit forms.
  // The live site is already HTTPS, and Vercel already sends HSTS.

  return directives.join("; ")
}

export function publicSecurityHeaders(options) {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
  ]
}

/** Existing portal headers. Later rules override the public values and must not weaken them. */
export const portalSecurityHeaders = [
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Permissions-Policy", value: "camera=(self), geolocation=()" },
]

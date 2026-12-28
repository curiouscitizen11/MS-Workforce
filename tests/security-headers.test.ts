import { describe, expect, it } from "vitest"
import { contentSecurityPolicy, portalSecurityHeaders, publicSecurityHeaders } from "@/lib/security-headers.mjs"

function headerMap(headers: { key: string; value: string }[]) {
  return Object.fromEntries(headers.map((header) => [header.key, header.value]))
}

describe("browser safety headers", () => {
  it("sets a same-origin CSP that still allows Next.js inline scripts, portal photos and JSON-LD", () => {
    const csp = contentSecurityPolicy({ preview: false, development: false })
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("script-src 'self' 'unsafe-inline'")
    expect(csp).toContain("style-src 'self' 'unsafe-inline'")
    expect(csp).toContain("img-src 'self' blob: data:")
    expect(csp).toContain("font-src 'self'")
    expect(csp).toContain("connect-src 'self'")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain("form-action 'self'")
    expect(csp).not.toContain("vercel.live")
    expect(csp).not.toContain("unsafe-eval")
    expect(csp).not.toContain("upgrade-insecure-requests")
    expect(csp).not.toContain("google")
    expect(csp).not.toContain("notion")
  })

  it("allows the Vercel preview toolbar without opening production to those hosts", () => {
    const preview = contentSecurityPolicy({ preview: true, development: false })
    expect(preview).toContain("https://vercel.live")
    expect(preview).toContain("https://vercel.com")
    expect(preview).toContain("https://assets.vercel.com")
    expect(preview).toContain("wss://ws-us3.pusher.com")
    expect(contentSecurityPolicy({ preview: false, development: false })).not.toContain("pusher.com")
  })

  it("keeps the existing portal headers and does not weaken framing, referrer or camera rules", () => {
    const portal = headerMap(portalSecurityHeaders)
    expect(portal["X-Robots-Tag"]).toBe("noindex, nofollow")
    expect(portal["X-Frame-Options"]).toBe("DENY")
    expect(portal["Referrer-Policy"]).toBe("same-origin")
    expect(portal["X-Content-Type-Options"]).toBe("nosniff")
    expect(portal["Permissions-Policy"]).toBe("camera=(self), geolocation=()")

    const publicHeaders = headerMap(publicSecurityHeaders({ preview: false, development: false }))
    expect(publicHeaders["X-Frame-Options"]).toBe("DENY")
    expect(publicHeaders["X-Content-Type-Options"]).toBe("nosniff")
    expect(publicHeaders["Content-Security-Policy"]).toContain("frame-ancestors 'none'")
    expect(publicHeaders["Permissions-Policy"]).toContain("camera=()")
  })
})

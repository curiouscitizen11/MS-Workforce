import { portalSecurityHeaders, publicSecurityHeaders } from "./lib/security-headers.mjs"

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    agentUpgrade: "security",
    serverActions: {
      bodySizeLimit: "12mb",
    },
  },
  async headers() {
    return [
      { source: "/", headers: publicSecurityHeaders() },
      { source: "/:path*", headers: publicSecurityHeaders() },
      { source: "/portal", headers: portalSecurityHeaders },
      { source: "/portal/:path*", headers: portalSecurityHeaders },
      { source: "/api/portal/:path*", headers: portalSecurityHeaders },
    ]
  },
}

export default nextConfig

import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { portalReachable } from "@/lib/portal/access"
import { portalAdminLoginRedirect, portalBuilderLoginRedirect, portalHomeLoginRedirect } from "@/lib/portal/session"

export function proxy(request: NextRequest) {
  if (portalReachable()) {
    const cookie = request.cookies.get("msw_portal")?.value
    const login =
      portalHomeLoginRedirect(request.nextUrl.pathname, cookie) ||
      portalAdminLoginRedirect(request.nextUrl.pathname, cookie) ||
      portalBuilderLoginRedirect(request.nextUrl.pathname, cookie)
    if (login) {
      const url = request.nextUrl.clone()
      url.pathname = login
      url.search = ""
      return NextResponse.redirect(url)
    }
    const requestHeaders = new Headers(request.headers)
    requestHeaders.set("x-msw-path", request.nextUrl.pathname)
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  const { pathname } = request.nextUrl

  // Daily jobs and the readiness check stay open. With no live config they do not call Notion or email.
  if (pathname.startsWith("/api/portal/cron")) return NextResponse.next()
  if (pathname === "/api/portal/ready") return NextResponse.next()

  if (pathname.startsWith("/api/portal")) {
    return NextResponse.json({ error: "Portal opening soon" }, { status: 503 })
  }

  const url = request.nextUrl.clone()
  url.pathname = "/portal-opening-soon"
  url.search = ""
  return NextResponse.rewrite(url)
}

export const config = {
  matcher: ["/portal", "/portal/:path*", "/join", "/api/portal/:path*"],
}

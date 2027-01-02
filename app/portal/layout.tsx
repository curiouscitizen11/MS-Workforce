import type { Metadata, Viewport } from "next"
import Link from "next/link"
import { cookies, headers } from "next/headers"
import { notFound } from "next/navigation"
import PortalOpeningSoon from "@/components/PortalOpeningSoon"
import { AddHomeHint } from "@/components/portal/AddHomeHint"
import { PortalBottomNav, PortalHeaderSlot, PortalMain } from "@/components/portal/PortalChrome"
import { portalReachable } from "@/lib/portal/access"
import { placementForBuilder } from "@/lib/portal/builder-portal"
import { invoiceForBuilder } from "@/lib/portal/builder-invoices"
import { timesheetForBuilder } from "@/lib/portal/builder-timesheets"
import { sydneyToday } from "@/lib/portal/dates"
import { readActor } from "@/lib/portal/session"
import { getStore } from "@/lib/portal/store"
import { THEME_COOKIE, themeFromCookie } from "@/lib/portal/theme"

export const metadata: Metadata = {
  title: {
    default: "Worker portal",
    template: "%s | MS Workforce",
  },
  description: "MS Workforce worker portal.",
  applicationName: "MS Workforce",
  manifest: "/portal/manifest",
  appleWebApp: {
    capable: true,
    title: "MS Workforce",
    statusBarStyle: "black-translucent",
  },
  robots: { index: false, follow: false },
  alternates: { canonical: null },
  openGraph: {
    title: "Worker portal",
    description: "MS Workforce worker portal.",
    url: "/portal",
  },
  twitter: {
    card: "summary",
    title: "Worker portal",
    description: "MS Workforce worker portal.",
  },
}

export const viewport: Viewport = {
  themeColor: "#0b1a2e",
}

export const dynamic = "force-dynamic"

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  if (!portalReachable()) {
    return (
      <div className="portal-root min-h-svh" data-theme="dark">
        <div className="mx-auto w-full max-w-[480px] px-5 py-8 md:px-8">
          <PortalOpeningSoon />
        </div>
      </div>
    )
  }
  const current = await readActor()
  const path = (await headers()).get("x-msw-path") || ""
  const placementMatch = /^\/portal\/builder\/placements\/([^/]+)\/?$/.exec(path)
  if (placementMatch && current?.kind === "builder") {
    const placement = await placementForBuilder(
      await getStore(),
      current.account.builderId,
      decodeURIComponent(placementMatch[1]),
      sydneyToday(),
    )
    if (!placement) notFound()
  }
  const timesheetMatch = /^\/portal\/builder\/timesheets\/([^/]+)\/?$/.exec(path)
  if (timesheetMatch && current?.kind === "builder") {
    const sheet = await timesheetForBuilder(await getStore(), current.account.builderId, decodeURIComponent(timesheetMatch[1]))
    if (!sheet) notFound()
  }
  const invoiceMatch = /^\/portal\/builder\/invoices\/([^/]+)\/?$/.exec(path)
  if (invoiceMatch && current?.kind === "builder") {
    const invoice = await invoiceForBuilder(
      await getStore(),
      current.account.builderId,
      decodeURIComponent(invoiceMatch[1]),
      sydneyToday(),
    )
    if (!invoice) notFound()
  }
  const home =
    current?.kind === "builder" ? "/portal/builder" : current?.worker.role === "admin" ? "/portal/admin" : "/portal"
  const chromeName = current?.kind === "builder" ? current.account.name : current?.worker.name
  const chromeRole = current?.kind === "builder" ? "builder" : current?.worker.role
  const theme = themeFromCookie((await cookies()).get(THEME_COOKIE)?.value)
  return (
    <div className="portal-root min-h-svh" data-theme={theme}>
      <header className="portal-header">
        <div className="portal-header-inner">
          {current && chromeName && chromeRole ? (
            <PortalHeaderSlot name={chromeName} role={chromeRole} />
          ) : (
            <span className="portal-header-side" />
          )}
          <Link href={current ? home : "/portal/login"} className="portal-wordmark flex min-h-12 flex-col justify-center">
            <span className="block text-[19px] font-semibold tracking-tight">
              MS <span className="text-teal">|</span> WORKFORCE
            </span>
            <span className="mt-1 block text-[11px] font-medium tracking-[0.2em] text-body">LABOUR HIRE</span>
          </Link>
          {current ? <span className="portal-header-side" /> : (
            <Link href="/" className="portal-header-site">
              Website
            </Link>
          )}
        </div>
      </header>
      <PortalMain>
        <AddHomeHint />
        {children}
      </PortalMain>
      {current?.kind === "person" ? <PortalBottomNav role={current.worker.role} /> : null}
    </div>
  )
}

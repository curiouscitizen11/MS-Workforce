"use client"

import { usePathname } from "next/navigation"
import { PortalNav } from "@/components/portal/Nav"
import { SideMenu } from "@/components/portal/SideMenu"
import { hidePortalChrome } from "@/lib/portal/chrome"

export function PortalHeaderSlot({ name, role }: { name: string; role: "worker" | "admin" | "builder" }) {
  const pathname = usePathname() || ""
  if (hidePortalChrome(pathname)) return <span className="portal-header-side" />
  return <SideMenu name={name} role={role} />
}

export function PortalBottomNav({ role }: { role: "worker" | "admin" }) {
  const pathname = usePathname() || ""
  if (hidePortalChrome(pathname)) return null
  return <PortalNav role={role} />
}

export function PortalMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || ""
  const wide =
    pathname.startsWith("/portal/admin/roster") ||
    pathname.startsWith("/portal/admin/payroll") ||
    pathname.startsWith("/portal/admin/reports")
  return <div className={wide ? "portal-main portal-main-wide" : "portal-main"}>{children}</div>
}

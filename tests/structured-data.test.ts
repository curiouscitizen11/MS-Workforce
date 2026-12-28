import { readFileSync } from "fs"
import path from "path"
import { describe, expect, it } from "vitest"
import sitemap from "@/app/sitemap"
import { EMAIL, JOBS_EMAIL, SITE_NAME, SITE_URL } from "@/components/site"

describe("public structured data and sitemap", () => {
  it("publishes LocalBusiness and EmploymentAgency details already on the site", () => {
    const layout = readFileSync(path.join(process.cwd(), "app/layout.tsx"), "utf8")
    expect(layout).toContain('"@type": ["LocalBusiness", "EmploymentAgency"]')
    expect(layout).toContain("application/ld+json")
    expect(layout).toContain("SITE_NAME")
    expect(layout).toContain("SITE_URL")
    expect(layout).toContain("EMAIL")
    expect(layout).toContain("JOBS_EMAIL")
    expect(layout).not.toContain("Pty Ltd")
    const organisation = layout.slice(layout.indexOf("const organisation"), layout.indexOf("export default function RootLayout"))
    expect(organisation).not.toMatch(/telephone|streetAddress|openingHours|aggregateRating|\bABN\b/i)
    expect(SITE_NAME).toBe("MS Workforce")
    expect(SITE_URL).toBe("https://www.msworkforce.au")
    expect(EMAIL).toBe("hello@msworkforce.au")
    expect(JOBS_EMAIL).toBe("jobs@msworkforce.au")
  })

  it("refreshes sitemap last-modified dates from the latest visible page changes", () => {
    const entries = sitemap()
    const byUrl = Object.fromEntries(entries.map((entry) => [entry.url, String(entry.lastModified).slice(0, 10)]))
    expect(byUrl[SITE_URL]).toBe("2026-11-10")
    expect(byUrl[SITE_URL + "/services"]).toBe("2026-11-10")
    expect(byUrl[SITE_URL + "/about"]).toBe("2026-11-10")
    expect(byUrl[SITE_URL + "/clients"]).toBe("2026-12-15")
    expect(byUrl[SITE_URL + "/candidates"]).toBe("2026-12-15")
    expect(byUrl[SITE_URL + "/contact"]).toBe("2026-12-15")
    expect(byUrl[SITE_URL + "/privacy"]).toBe("2026-12-15")
    expect(entries.every((entry) => String(entry.lastModified).slice(0, 10) !== "2026-11-06")).toBe(true)
  })
})

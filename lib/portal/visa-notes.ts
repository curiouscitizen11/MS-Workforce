import { isMock } from "@/lib/portal/config"
import { toE164 } from "@/lib/portal/phone"
import type { VisaNote } from "@/lib/portal/roster"
import type { Worker } from "@/lib/portal/types"

export type NotionVisaPage = {
  id: string
  mobile?: string
  visaType?: string
  visaConditions?: string
  hasType: boolean
  hasConditions: boolean
}

type NotionPage = {
  id?: string
  properties?: Record<string, unknown>
}

function textOf(value: unknown, key: "plain_text" | "phone_number" | "name"): string {
  if (!value || typeof value !== "object") return ""
  const direct = (value as Record<string, unknown>)[key]
  return typeof direct === "string" ? direct : ""
}

function richText(value: unknown): string {
  if (!value || typeof value !== "object") return ""
  const blocks = (value as { rich_text?: unknown }).rich_text
  if (!Array.isArray(blocks)) return ""
  return blocks.map((block) => textOf(block, "plain_text")).join("").trim()
}

function selectName(value: unknown): string {
  if (!value || typeof value !== "object") return ""
  return textOf((value as { select?: unknown }).select, "name").trim()
}

function phoneNumber(value: unknown): string | undefined {
  const phone = textOf(value, "phone_number").trim()
  return phone || undefined
}

export function readVisaPage(page: NotionPage): NotionVisaPage | null {
  if (!page.id) return null
  const properties = page.properties || {}
  const hasType = Object.prototype.hasOwnProperty.call(properties, "Visa type")
  const hasConditions = Object.prototype.hasOwnProperty.call(properties, "Visa conditions")
  return {
    id: page.id,
    mobile: Object.prototype.hasOwnProperty.call(properties, "Mobile") ? phoneNumber(properties.Mobile) : undefined,
    hasType,
    hasConditions,
    visaType: hasType ? selectName(properties["Visa type"]) : undefined,
    visaConditions: hasConditions ? richText(properties["Visa conditions"]) : undefined,
  }
}

function sameMobile(left?: string, right?: string): boolean {
  if (!left || !right) return false
  const a = toE164(left) || left.replace(/\D/g, "")
  const b = toE164(right) || right.replace(/\D/g, "")
  return a.length >= 9 && a === b
}

export function visaNotesByWorker(
  workers: { id: string; mobile?: string; notionPageId?: string }[],
  pages: NotionVisaPage[],
): Map<string, VisaNote> {
  const notes = new Map<string, VisaNote>()
  for (const worker of workers) {
    const page =
      pages.find((item) => worker.notionPageId && item.id === worker.notionPageId) ||
      pages.find((item) => sameMobile(worker.mobile, item.mobile))
    if (!page) continue
    const note: VisaNote = {}
    if (page.hasType) note.visaType = page.visaType || ""
    if (page.hasConditions) note.visaConditions = page.visaConditions || ""
    notes.set(worker.id, note)
  }
  return notes
}

async function queryVisaPages(database: string): Promise<NotionVisaPage[]> {
  const { notionRequest } = await import("@/lib/portal/notion/client")
  const pages: NotionVisaPage[] = []
  let cursor: string | undefined
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const body: { page_size: number; start_cursor?: string } = { page_size: 100 }
    if (cursor) body.start_cursor = cursor
    const response = await notionRequest("/databases/" + database + "/query", {
      method: "POST",
      body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error("Notion visa read failed")
    const payload = (await response.json()) as {
      results?: NotionPage[]
      has_more?: boolean
      next_cursor?: string | null
    }
    for (const result of payload.results || []) {
      const read = readVisaPage(result)
      if (read) pages.push(read)
    }
    if (!payload.has_more || !payload.next_cursor) break
    cursor = payload.next_cursor
  }
  return pages
}

/** Live portal only. Demo mode keeps the visa text already stored on the worker. A failed read leaves that copy as it is. */
export async function loadVisaNotes(workers: Worker[]): Promise<Map<string, VisaNote>> {
  if (isMock()) return new Map()
  const database = process.env.NOTION_WORKERS_DB
  if (!database) return new Map()
  try {
    const pages = await queryVisaPages(database)
    return visaNotesByWorker(workers, pages)
  } catch {
    return new Map()
  }
}

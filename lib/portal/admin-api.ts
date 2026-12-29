import { NextResponse } from "next/server"
import { readSession } from "@/lib/portal/session"

export async function requireAdminApi() {
  const current = await readSession()
  if (!current || current.worker.role !== "admin") {
    return { ok: false as const, response: NextResponse.json({ error: "Admin login is required." }, { status: 401 }) }
  }
  return { ok: true as const, current }
}

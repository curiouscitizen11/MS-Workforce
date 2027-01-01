import { NextResponse } from "next/server"
import { readBuilderSession, readSession } from "@/lib/portal/session"

export async function requireBuilderApi() {
  const current = await readBuilderSession()
  if (!current) {
    const person = await readSession()
    if (person) {
      return { ok: false as const, response: NextResponse.json({ error: "Builder login is required." }, { status: 403 }) }
    }
    return { ok: false as const, response: NextResponse.json({ error: "Builder login is required." }, { status: 401 }) }
  }
  return { ok: true as const, current }
}

import { NextResponse } from "next/server"
import { requireBuilderApi } from "@/lib/portal/builder-api"
import { timesheetForBuilder } from "@/lib/portal/builder-timesheets"
import { getStore } from "@/lib/portal/store"

export const dynamic = "force-dynamic"

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireBuilderApi()
  if (!auth.ok) return auth.response
  const { id } = await context.params
  const timesheet = await timesheetForBuilder(await getStore(), auth.current.account.builderId, id)
  if (!timesheet) return NextResponse.json({ error: "Timesheet not found." }, { status: 404 })
  return NextResponse.json({ timesheet })
}

import type { Timesheet, TimesheetCorrection, TimesheetSignedVersion } from "@/lib/portal/types"

export function signedVersionFrom(sheet: Timesheet): TimesheetSignedVersion {
  return {
    start: sheet.start,
    finish: sheet.finish,
    breakMinutes: sheet.breakMinutes,
    breakStart: sheet.breakStart,
    totalHours: sheet.totalHours,
    supervisorName: sheet.supervisorName,
    supervisorEmail: sheet.supervisorEmail,
    supervisorRole: sheet.supervisorRole,
    signaturePng: sheet.signaturePng,
    signatureIp: sheet.signatureIp,
    signatureUserAgent: sheet.signatureUserAgent,
    status: sheet.status,
    approvedAt: sheet.approvedAt,
  }
}

export function preserveOriginalSigned(sheet: Timesheet): Timesheet {
  if (sheet.originalSigned) return sheet
  if (!sheet.signaturePng && sheet.status !== "Confirmed by phone" && sheet.status !== "Approved") return sheet
  return { ...sheet, originalSigned: signedVersionFrom(sheet) }
}

export function appendCorrection(
  sheet: Timesheet,
  correction: TimesheetCorrection,
): Timesheet {
  const withOriginal = preserveOriginalSigned(sheet)
  return {
    ...withOriginal,
    corrections: [...(withOriginal.corrections || []), correction],
    corrected: true,
  }
}

export function originalSignatureKept(sheet: Timesheet, signaturePng?: string): boolean {
  if (!signaturePng) return true
  if (sheet.signaturePng === signaturePng) return true
  return sheet.originalSigned?.signaturePng === signaturePng
}

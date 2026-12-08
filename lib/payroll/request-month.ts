/** The payroll month a ứng tiền request belongs to, so each month lists only its own:
 * approved → the month it was added to; pending → `openMonth` (the earliest month not yet
 * closed, where approval would put it); rejected → the Vietnam month it was rejected in. */
export function requestMonth(r: { status: string; payrollMonth?: string | null; createdAt?: string | null; decidedAt?: string | null }, openMonth: string): string {
  if (r.status === "approved" && r.payrollMonth) return r.payrollMonth;
  if (r.status === "pending") return openMonth;
  const at = Date.parse(String(r.decidedAt || r.createdAt || ""));
  return Number.isFinite(at) ? new Date(at + 7 * 3600_000).toISOString().slice(0, 7) : openMonth;
}

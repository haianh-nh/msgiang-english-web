// Calendar values in Vietnam time (UTC+7, no DST), independent of the
// browser's or server's own timezone.
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const WEEKDAYS = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];

const vnShifted = (now: Date) => new Date(now.getTime() + VN_OFFSET_MS);
const pad = (n: number) => String(n).padStart(2, "0");

/** YYYY-MM-DD of "now" in Vietnam. */
export function vnToday(now: Date = new Date()): string {
  const d = vnShifted(now);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** YYYY-MM of "now" in Vietnam. */
export const vnMonth = (now: Date = new Date()) => vnToday(now).slice(0, 7);

/** 1 = Thứ 2 … 7 = Chủ nhật. */
export function vnWeekday(now: Date = new Date()): number {
  return weekdayOf(vnToday(now));
}

/** Weekday (1 = Thứ 2 … 7 = Chủ nhật) of a YYYY-MM-DD date. */
export function weekdayOf(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7;
}

/** YYYY-MM-DD shifted by n days. */
export function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** "Chủ nhật, 06/12/2026" */
export function vnDateLabel(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  const wd = weekdayOf(ymd);
  return `${WEEKDAYS[wd % 7]}, ${d}/${m}/${y}`;
}

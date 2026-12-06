// Server-side checks for /api/attendance/save that do not trust the browser:
// the session key must describe the same class/date/time the time-window check
// used, and every row must belong to a student who can be in that session.

const DAY_KEYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function hm(v: unknown) {
  const m = String(v || "").match(/^(\d{1,2}):(\d{2})/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : "";
}

export type RosterSources = {
  /** Students whose class is this class. */
  enrolled: Set<string>;
  /** Students with a makeup plan (any status) whose target is this session. */
  planned: Set<string>;
  /** Students already stored in this session's attendance rows. */
  existing: Set<string>;
};

export function checkSessionKey(body: any, sessionKey: string, classId: string): string | null {
  const parts = String(sessionKey).split("|");
  const date = String(body?.date || "");
  if (parts.length !== 4 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Mã buổi học không hợp lệ.";
  const [kClass, kDate, kDay, kTime] = parts;
  const [kStart, kEnd] = kTime.split("-");
  const weekday = DAY_KEYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
  if (
    kClass !== classId ||
    kDate !== date ||
    kDay !== weekday ||
    (body?.day && String(body.day) !== kDay) ||
    hm(kStart) !== hm(body?.start) ||
    hm(kEnd) !== hm(body?.end) ||
    !hm(kStart) || !hm(kEnd)
  ) {
    return "Thông tin buổi học không khớp với mã buổi. Tải lại trang rồi thử lại.";
  }
  return null;
}

export function makeupStudentsInRequest(body: any): Set<string> {
  const out = new Set<string>();
  for (const m of Array.isArray(body?.manualMakeups) ? body.manualMakeups : []) {
    const id = m?.student?.id ?? m?.studentId;
    if (id) out.add(String(id));
  }
  for (const p of Array.isArray(body?.pendingMakeupPlans) ? body.pendingMakeupPlans : []) {
    if (p?.studentId) out.add(String(p.studentId));
  }
  return out;
}

/** Returns an error message for the first row that does not belong, else null. */
export function checkRoster(rows: { student_id: string; row_type: string }[], src: RosterSources, requestMakeups: Set<string>): string | null {
  for (const r of rows) {
    const id = String(r.student_id);
    if (src.existing.has(id)) continue;
    if (r.row_type === "official") {
      if (!src.enrolled.has(id)) return "Danh sách có học sinh không thuộc lớp này. Tải lại trang rồi thử lại.";
    } else if (r.row_type === "makeup") {
      if (!src.planned.has(id) && !requestMakeups.has(id)) return "Danh sách có học sinh học bù không được xếp vào buổi này. Tải lại trang rồi thử lại.";
    } else {
      return "Loại dòng điểm danh không hợp lệ.";
    }
  }
  return null;
}

/** Weekday key (Mon..Sun) of a YYYY-MM-DD date, independent of server timezone. */
export function dayKeyOf(date: string): string {
  return DAY_KEYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
}

/** Validates a class makeup slot; returns normalized fields or an error. */
export function checkMakeupSlot(body: any): { error: string } | { date: string; day: string; start: string; end: string } {
  const date = String(body?.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`))) return { error: "Ngày dạy bù không hợp lệ." };
  const start = hm(body?.start), end = hm(body?.end);
  if (!start || !end || start >= end) return { error: "Giờ dạy bù không hợp lệ." };
  return { date, day: dayKeyOf(date), start, end };
}

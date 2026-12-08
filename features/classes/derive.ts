// Class list rules, ported from public/v15/app.js (gradeOfClassName, sortClassesByGrade,
// isTutoringSupportClass) and classes-runtime.js (suggestPromotedClassName).
import { addDaysYmd, weekdayOf } from "@/lib/client/vn-time";
import { parseClassSessions, type DayKey, type Slot } from "@/features/schedule/sessions";

export type Student = { id: string; name: string; contact?: string; contactInfo?: string; parentName?: string; parentPhone?: string; note?: string; studyNote?: string; enrollmentStartDate?: string; tuitionRegularStartMonth?: string };
export type ClassRow = {
  id: string; name: string; teacher?: string; teacherId?: string | null; ta?: string; taId?: string | null;
  time?: string; scheduleVersions?: { from: string; time: string }[]; status?: string; startDate?: string; endDate?: string; grade?: string; note?: string; oneOnOne?: boolean; students?: Student[];
};
export type Teacher = { id: string; name?: string; status?: string; roles?: string[] };

export const DAYS: { key: DayKey; label: string }[] = [
  { key: "Mon", label: "Thứ 2" }, { key: "Tue", label: "Thứ 3" }, { key: "Wed", label: "Thứ 4" }, { key: "Thu", label: "Thứ 5" },
  { key: "Fri", label: "Thứ 6" }, { key: "Sat", label: "Thứ 7" }, { key: "Sun", label: "Chủ nhật" },
];
export const dayLabel = (k: string) => DAYS.find((d) => d.key === k)?.label || k;

export const isTutoringClass = (c: ClassRow) => String(c.note || "").startsWith("__tutoring_session__") || String(c.grade || "").toLowerCase() === "học kèm";
export const isEnded = (c: ClassRow) => String(c.status || "active").toLowerCase() === "ended";

function gradeKey(name: string) {
  const s = String(name || "").trim();
  const m = s.match(/^G\s*(\d+)\s*\./i) || s.match(/^(\d+)\s*\./);
  if (m) return m[1];
  return /^GK/i.test(s) ? "K" : "";
}
export const gradeLabel = (name: string) => { const g = gradeKey(name); return g === "K" ? "Khối K" : g ? `Khối ${g}` : "Khối khác"; };
const gradeOrder = (name: string) => { const g = gradeKey(name); if (g === "K") return 0; const n = parseInt(g, 10); return Number.isFinite(n) ? n : 99; };
const classNumber = (name: string) => { const m = String(name || "").match(/(?:G\s*)?\d+\s*\.\s*(\d+)/i); return m ? parseInt(m[1], 10) : 0; };

export function sortByGrade<T extends { name: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => gradeOrder(a.name) - gradeOrder(b.name) || classNumber(a.name) - classNumber(b.name) || a.name.localeCompare(b.name, "vi", { numeric: true }));
}
export function groupByGrade<T extends { name: string }>(rows: T[]) {
  const map = new Map<string, T[]>();
  for (const c of sortByGrade(rows)) {
    const k = gradeLabel(c.name);
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(c);
  }
  return [...map.entries()].map(([grade, items]) => ({ grade, items }));
}

/** "Thứ 2, Thứ 5 · 17:30–19:00" grouped by time range. */
export function scheduleLabel(time?: string) {
  const slots = parseClassSessions(time);
  if (!slots.length) return "Chưa có lịch";
  const byTime = new Map<string, string[]>();
  for (const s of slots) {
    const k = `${s.start}–${s.end}`;
    byTime.set(k, [...(byTime.get(k) || []), dayLabel(s.day)]);
  }
  return [...byTime.entries()].map(([t, days]) => `${days.join(", ")} · ${t}`).join("; ");
}

export function suggestPromotedName(name: string) {
  const raw = String(name || "").trim();
  const m = raw.match(/^G\s*(\d+)\s*\.(\d+)/i) || raw.match(/^(\d+)\s*\.(\d+)/);
  if (m) return `G${Number(m[1]) + 1}.${m[2]}`;
  if (/^GK/i.test(raw)) return "G1.1";
  return raw ? `${raw} - New` : "G4.1";
}

/** First date on or after `from` that falls on one of the given days. */
export function firstDateOn(days: DayKey[], from: string) {
  for (let i = 0; i < 7; i++) {
    const d = addDaysYmd(from, i);
    const key = DAYS[weekdayOf(d) - 1].key;
    if (days.includes(key)) return d;
  }
  return from;
}

export type ScheduleDraft = { day: DayKey; start: string; end: string }[];
/** Validation shared by create / edit / promote forms; returns an error message or "". */
export function scheduleError(rows: ScheduleDraft) {
  if (!rows.length) return "Chọn ít nhất một buổi học.";
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.start || !r.end || r.start >= r.end) return "Giờ bắt đầu phải nhỏ hơn giờ kết thúc.";
    const k = `${r.day}|${r.start}-${r.end}`;
    if (seen.has(k)) return "Hai buổi học không được trùng cùng thứ và cùng khung giờ.";
    seen.add(k);
  }
  return "";
}
export const draftFromTime = (time?: string): ScheduleDraft => parseClassSessions(time).map((s: Slot) => ({ day: s.day, start: s.start, end: s.end }));
export const draftSignature = (rows: ScheduleDraft) => rows.map((r) => `${r.day}|${r.start}-${r.end}`).sort().join(";");

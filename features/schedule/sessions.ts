// Weekly lessons of a class, derived from its schedule text (e.g. "17h30 - 19h00 Mon; Thu").
// The rules mirror parseClassSessions()/extractTimeRange()/extractDays() in
// public/v15/app.js so session keys stay identical to what is stored in the database.

export type DayKey = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";
export type Slot = { day: DayKey; start: string; end: string };

export type ClassLike = {
  id: string;
  name: string;
  teacherId?: string | null;
  taId?: string | null;
  time?: string;
  /** Every schedule version; from "" = since the class started. */
  scheduleVersions?: { from: string; time: string }[];
  status?: string;
  startDate?: string;
  endDate?: string;
  students?: { id: string; name?: string }[];
};

export type ScheduleVersions = { from: string; time: string }[] | undefined;

/** The schedule text in force on `date`: the latest version not starting after it. */
export function timeOn(c: { time?: string; scheduleVersions?: ScheduleVersions }, date: string): string | undefined {
  const v = c.scheduleVersions;
  if (!v || !v.length) return c.time;
  let pick = v[0];
  for (const x of v) if (x.from <= date) pick = x;
  return pick.time;
}

/** A schedule version that starts after `today`, if one is set. */
export function upcomingVersion(c: { scheduleVersions?: ScheduleVersions }, today: string) {
  return (c.scheduleVersions || []).find((x) => x.from > today) || null;
}

/** The newest version: what the edit form starts from. */
export const latestTime = (c: { time?: string; scheduleVersions?: ScheduleVersions }) => {
  const v = c.scheduleVersions;
  return v && v.length ? v[v.length - 1].time : c.time;
};

// Same order as the old DAY_ALIASES table.
const DAY_ALIASES: [DayKey, RegExp][] = [
  ["Thu", /\b(thu|thur|thurs|thursday)\b/i],
  ["Tue", /\b(tue|tues|tuesday)\b/i],
  ["Mon", /\b(mon|monday)\b/i],
  ["Wed", /\b(wed|wednesday)\b/i],
  ["Fri", /\b(fri|friday)\b/i],
  ["Sat", /\b(sat|saturday)\b/i],
  ["Sun", /\b(sun|sunday)\b/i],
];
const DAY_ORDER: DayKey[] = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function normTime(h: string, m: string): string {
  let mm = String(m || "").trim() || "00";
  mm = mm.padStart(2, "0").slice(0, 2);
  return `${String(h || "0").padStart(2, "0")}:${mm}`;
}

function extractRange(segment: string, last: { start: string; end: string } | null) {
  const s = segment.replace(/[–—]/g, "-").replace(/\s+/g, " ");
  const m = s.match(/(\d{1,2})\s*h?\s*(\d{0,2})\s*-\s*(\d{1,2})\s*h?\s*(\d{0,2})/i);
  return m ? { start: normTime(m[1], m[2]), end: normTime(m[3], m[4]) } : last;
}

function extractDays(segment: string): DayKey[] {
  const found = DAY_ALIASES.filter(([, re]) => re.test(segment)).map(([k]) => k);
  return Array.from(new Set(found)).sort((a, b) => DAY_ORDER.indexOf(a) - DAY_ORDER.indexOf(b));
}

export function parseClassSessions(time: string | undefined): Slot[] {
  let last: { start: string; end: string } | null = null;
  const out: Slot[] = [];
  for (const part of String(time || "").split(";").map((x) => x.trim()).filter(Boolean)) {
    const range = extractRange(part, last);
    if (range) last = range;
    if (!range) continue;
    for (const day of extractDays(part)) out.push({ day, start: range.start, end: range.end });
  }
  return out;
}

export const sessionKey = (classId: string, date: string, day: DayKey | string, start: string, end: string) =>
  `${classId}|${date}|${day}|${start}-${end}`;

const INACTIVE = ["ended", "inactive", "cancelled", "canceled", "deleted", "archived"];
export const classIsActive = (c: ClassLike) => !INACTIVE.includes(String(c.status || "active").toLowerCase());

/** Same as classSessionVisible() in the old app: active, started, not past its end date. */
export function classRunsOn(c: ClassLike, date: string): boolean {
  if (!classIsActive(c)) return false;
  const start = c.startDate || "2026-06-01";
  if (date < start) return false;
  if (c.endDate && date > c.endDate) return false;
  return true;
}

/** "Mon".."Sun" for weekday number 1..7 (1 = Thứ 2). */
export const dayKeyOfWeekday = (n: number): DayKey => DAY_ORDER[(n - 1 + 7) % 7];

import { canManage, type SessionUser } from "@/lib/client/roles";
import { addDaysYmd, weekdayOf } from "@/lib/client/vn-time";
import { myTeacherIds, type TeacherLike } from "@/features/overview/derive";
import { classRunsOn, dayKeyOfWeekday, parseClassSessions, sessionKey, timeOn, type ClassLike, type DayKey } from "./sessions";

export type WeekClass = ClassLike & { teacher?: string; ta?: string; students?: { id: string; name?: string; studyNote?: string }[] };
export type SubstitutionMap = Record<string, { teacher?: { id: string; name: string }; ta?: { id: string; name: string } } | undefined>;

export type MakeupSessionRow = {
  id: string; classId: string; className?: string; teacherId?: string | null; teacher?: string;
  sourceSessionKey?: string; date: string; day?: string; start: string; end: string; sessionKind?: string; reason?: string;
  classSnapshot?: { name?: string; teacher?: string; students?: { id: string; name?: string }[] } | null;
};

export type ScheduleData = {
  classCancellations?: Record<string, { classId?: string; reason?: string } | undefined>;
  classMakeupSessions?: MakeupSessionRow[];
  attendanceSessions?: Record<string, AttendanceRecord | undefined>;
  makeupPlans?: MakeupPlan[];
  makeupStudents?: Record<string, { id: string; name: string; classId: string; className: string; studyNote?: string }>;
  classMakeupBySource?: Record<string, ClassMakeupSlot | undefined>;
  substitutions?: SubstitutionMap;
} | null | undefined;

export type ClassMakeupSlot = { id: string; date: string; start: string; end: string; teacherId: string | null; reason: string };

export type MakeupPlan = { id: string; studentId: string; sourceClassId?: string; targetSessionKey: string; status?: string; absenceId?: string };
export type AttendanceRow = { studentId: string; type: string; status: string; note?: string };
export type AttendanceRecord = { saved?: boolean; editable?: boolean; rows?: Record<string, AttendanceRow>; updatedAt?: string };

export type WeekSession = {
  key: string;
  classId: string;
  className: string;
  teacher: string;
  date: string;
  day: DayKey;
  start: string;
  end: string;
  kind: "regular" | "class_makeup" | "tutoring";
  cancelled: boolean;
  cancelReason?: string;
  /** Makeup slot of a cancelled lesson, if one was scheduled. */
  makeup?: ClassMakeupSlot;
  teacherId?: string | null;
  ta?: string;
  taId?: string | null;
  /** Dạy thay: which roles are covered by someone else, with the original names. */
  covered?: { teacher?: string; ta?: string };
  studentCount: number;
  /** Students of a tutoring/makeup-only class that is not in /api/classes. */
  snapshotStudents?: { id: string; name?: string }[];
};

export type StatusKey = "cancelled" | "todo" | "live" | "done" | "unattended";

const DAY_LABELS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];

export function weekStartOf(ymd: string): string {
  return addDaysYmd(ymd, 1 - weekdayOf(ymd));
}

export function weekDays(weekStart: string) {
  return DAY_LABELS.map((label, i) => {
    const date = addDaysYmd(weekStart, i);
    return { date, label, day: dayKeyOfWeekday(i + 1) };
  });
}

export const dayLabel = (day: DayKey) => DAY_LABELS[["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(day)] || day;

/** Replace the teacher/TA of each lesson by its substitute, keeping the original names. */
export function applySubstitutions<T extends { key: string; teacher?: string; teacherId?: string | null; ta?: string; taId?: string | null; covered?: { teacher?: string; ta?: string } }>(rows: T[], subs: SubstitutionMap | undefined): T[] {
  if (!subs) return rows;
  return rows.map((r) => {
    const sub = subs[r.key];
    if (!sub) return r;
    const out = { ...r, covered: { ...(r.covered || {}) } };
    if (sub.teacher) { out.covered!.teacher = r.teacher || "—"; out.teacher = sub.teacher.name; out.teacherId = sub.teacher.id; }
    if (sub.ta) { out.covered!.ta = r.ta || "—"; out.ta = sub.ta.name; out.taId = sub.ta.id; }
    return out;
  });
}

/** Lessons a teacher/TA sees: their own (even when covered by someone else) and the ones they cover. */
function mineOnly(rows: WeekSession[], originals: Map<string, { teacherId?: string | null; taId?: string | null }>, mine: Set<string>) {
  return rows.filter((r) => {
    const o = originals.get(r.key) || {};
    return [r.teacherId, r.taId, o.teacherId, o.taId].some((id) => id && mine.has(String(id)));
  });
}

export function buildWeekSessions(args: { classes: WeekClass[]; teachers: TeacherLike[]; schedule: ScheduleData; user: SessionUser; weekStart: string }): WeekSession[] {
  const { classes, teachers, schedule, user, weekStart } = args;
  const days = weekDays(weekStart);
  const cancellations = schedule?.classCancellations || {};
  const rows: WeekSession[] = [];

  for (const c of classes) {
    for (const d of days) {
      if (!classRunsOn(c, d.date)) continue;
      // Each day follows the schedule version in force that day.
      for (const slot of parseClassSessions(timeOn(c, d.date))) {
        if (slot.day !== d.day) continue;
        const key = sessionKey(c.id, d.date, slot.day, slot.start, slot.end);
        const cancel = cancellations[key];
        rows.push({
          key, classId: c.id, className: c.name, teacher: c.teacher || "", teacherId: c.teacherId || null, ta: c.ta || "", taId: c.taId || null,
          date: d.date, day: slot.day, start: slot.start, end: slot.end, kind: "regular",
          cancelled: !!cancel, cancelReason: cancel ? cancel.reason || "Nghỉ buổi học" : undefined,
          makeup: cancel ? schedule?.classMakeupBySource?.[key] : undefined,
          studentCount: c.students?.length || 0,
        });
      }
    }
  }

  const end = addDaysYmd(weekStart, 7);
  for (const m of schedule?.classMakeupSessions || []) {
    if (m.date < weekStart || m.date >= end) continue;
    const day = dayKeyOfWeekday(weekdayOf(m.date));
    const cls = classes.find((c) => c.id === m.classId);
    rows.push({
      key: sessionKey(m.classId, m.date, day, m.start, m.end),
      classId: m.classId,
      className: m.className || cls?.name || "Lớp học bù",
      teacher: m.teacher || cls?.teacher || "",
      teacherId: m.teacherId || cls?.teacherId || null,
      ta: cls?.ta || "", taId: cls?.taId || null,
      date: m.date, day, start: m.start, end: m.end,
      kind: m.sessionKind === "tutoring" ? "tutoring" : "class_makeup",
      cancelled: false,
      studentCount: cls?.students?.length ?? m.classSnapshot?.students?.length ?? 0,
      snapshotStudents: cls ? undefined : m.classSnapshot?.students || [],
    });
  }

  const originals = new Map(rows.map((r) => [r.key, { teacherId: r.teacherId, taId: r.taId }]));
  let out = applySubstitutions(rows, schedule?.substitutions);
  if (!canManage(user)) out = mineOnly(out, originals, new Set(myTeacherIds(user, teachers)));
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.className.localeCompare(b.className, "vi"));
}

export const vnTime = (date: string, hm: string) => Date.parse(`${date}T${hm}:00+07:00`);

const LABELS: Record<StatusKey, string> = { cancelled: "Nghỉ", todo: "Chưa dạy", live: "Đang dạy", done: "Đã dạy", unattended: "Chưa điểm danh" };

export function sessionStatus(s: WeekSession, nowMs: number, attendance: Record<string, AttendanceRecord | undefined> | undefined) {
  let key: StatusKey;
  if (s.cancelled) key = "cancelled";
  else if (nowMs < vnTime(s.date, s.start)) key = "todo";
  else if (nowMs <= vnTime(s.date, s.end)) key = "live";
  else key = attendance?.["att_" + s.key]?.saved ? "done" : "unattended";
  let label = LABELS[key];
  if (s.kind !== "regular" && (key === "todo" || key === "live" || key === "done")) {
    label = key === "todo" ? "Dạy bù" : key === "live" ? "Đang dạy bù" : "Đã dạy bù";
  }
  return { key, label };
}

/** Absent/late counts of a saved attendance record; null when nothing is saved yet. */
export function attendanceSummary(record: AttendanceRecord | undefined) {
  if (!record?.saved) return null;
  const rows = Object.values(record.rows || {}).filter(Boolean) as AttendanceRow[];
  return {
    total: rows.length,
    absent: rows.filter((r) => r.status === "absent").length,
    late: rows.filter((r) => r.status === "late").length,
  };
}

/** Distinct start times of the week, in order: the rows of the timetable. */
export function timeRows(sessions: WeekSession[]) {
  return [...new Set(sessions.map((x) => x.start))].sort();
}

import { canManage, type SessionUser } from "@/lib/client/roles";
import { addDaysYmd, weekdayOf } from "@/lib/client/vn-time";
import { myTeacherIds, type TeacherLike } from "@/features/overview/derive";
import { classRunsOn, dayKeyOfWeekday, parseClassSessions, sessionKey, timeOn, type ClassLike, type DayKey } from "./sessions";

export type WeekClass = ClassLike & { teacher?: string; ta?: string; students?: { id: string; name?: string }[] };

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
  makeupStudents?: Record<string, { id: string; name: string; classId: string; className: string }>;
  classMakeupBySource?: Record<string, ClassMakeupSlot | undefined>;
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

function inScope(classes: WeekClass[], teachers: TeacherLike[], user: SessionUser) {
  if (canManage(user)) return classes;
  const mine = new Set(myTeacherIds(user, teachers));
  return classes.filter((c) => (c.teacherId && mine.has(c.teacherId)) || (c.taId && mine.has(c.taId)));
}

export function buildWeekSessions(args: { classes: WeekClass[]; teachers: TeacherLike[]; schedule: ScheduleData; user: SessionUser; weekStart: string }): WeekSession[] {
  const { classes, teachers, schedule, user, weekStart } = args;
  const days = weekDays(weekStart);
  const cancellations = schedule?.classCancellations || {};
  const rows: WeekSession[] = [];

  for (const c of inScope(classes, teachers, user)) {
    for (const d of days) {
      if (!classRunsOn(c, d.date)) continue;
      // Each day follows the schedule version in force that day.
      for (const slot of parseClassSessions(timeOn(c, d.date))) {
        if (slot.day !== d.day) continue;
        const key = sessionKey(c.id, d.date, slot.day, slot.start, slot.end);
        const cancel = cancellations[key];
        rows.push({
          key, classId: c.id, className: c.name, teacher: c.teacher || "", teacherId: c.teacherId || null,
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
      date: m.date, day, start: m.start, end: m.end,
      kind: m.sessionKind === "tutoring" ? "tutoring" : "class_makeup",
      cancelled: false,
      studentCount: cls?.students?.length ?? m.classSnapshot?.students?.length ?? 0,
      snapshotStudents: cls ? undefined : m.classSnapshot?.students || [],
    });
  }

  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.className.localeCompare(b.className, "vi"));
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

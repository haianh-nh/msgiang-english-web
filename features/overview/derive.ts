import { canManage, type SessionUser } from "@/lib/client/roles";
import { weekdayOf } from "@/lib/client/vn-time";
import { classIsActive, classRunsOn, dayKeyOfWeekday, parseClassSessions, sessionKey, timeOn, type ClassLike } from "@/features/schedule/sessions";

export type TeacherLike = { id: string; userId?: string; phone?: string; name?: string };

type ScheduleState = {
  classCancellations?: Record<string, unknown>;
  classMakeupSessions?: { id: string; classId: string; className?: string; teacherId?: string | null; date: string; start: string; end: string; sessionKind?: string; reason?: string }[];
  attendanceSessions?: Record<string, { saved?: boolean } | undefined>;
  substitutions?: Record<string, { teacher?: { id: string; name: string }; ta?: { id: string; name: string } } | undefined>;
} | null | undefined;

export type TodayRow = {
  key: string;
  classId: string;
  className: string;
  start: string;
  end: string;
  kind: "regular" | "class_makeup" | "tutoring";
  attendanceSaved: boolean;
};

/** Teacher rows that belong to this account (older duplicate rows share the phone). */
export function myTeacherIds(user: SessionUser, teachers: TeacherLike[]): string[] {
  return teachers
    .filter((t) => (t.userId && t.userId === user.id) || (user.phone && t.phone && t.phone === user.phone))
    .map((t) => t.id);
}

function classesInScope(classes: ClassLike[], teachers: TeacherLike[], user: SessionUser): ClassLike[] {
  if (canManage(user)) return classes;
  const mine = new Set(myTeacherIds(user, teachers));
  return classes.filter((c) => (c.teacherId && mine.has(c.teacherId)) || (c.taId && mine.has(c.taId)));
}

export function todaySessions(args: { classes: ClassLike[]; teachers: TeacherLike[]; schedule: ScheduleState; user: SessionUser; today: string }): TodayRow[] {
  const { classes, teachers, schedule, user, today } = args;
  const day = dayKeyOfWeekday(weekdayOf(today));
  const cancelled = schedule?.classCancellations || {};
  const attendance = schedule?.attendanceSessions || {};
  const rows: TodayRow[] = [];

  // Dạy thay: a teacher sees today's lessons they cover and not the ones someone covers for them.
  const manage = canManage(user);
  const mine = new Set(myTeacherIds(user, teachers));
  const subs = schedule?.substitutions || {};
  const effective = (key: string, teacherId?: string | null, taId?: string | null) =>
    [subs[key]?.teacher?.id ?? teacherId, subs[key]?.ta?.id ?? taId].some((id) => id && mine.has(String(id)));

  for (const c of classes) {
    if (!classRunsOn(c, today)) continue;
    for (const slot of parseClassSessions(timeOn(c, today))) {
      if (slot.day !== day) continue;
      const key = sessionKey(c.id, today, slot.day, slot.start, slot.end);
      if (cancelled[key]) continue;
      if (!manage && !effective(key, c.teacherId, c.taId)) continue;
      rows.push({ key, classId: c.id, className: c.name, start: slot.start, end: slot.end, kind: "regular", attendanceSaved: !!attendance["att_" + key]?.saved });
    }
  }

  // The schedule API already limits makeup sessions to what this user may see.
  for (const m of schedule?.classMakeupSessions || []) {
    if (m.date !== today) continue;
    const key = sessionKey(m.classId, m.date, day, m.start, m.end);
    rows.push({
      key: "makeup:" + m.id,
      classId: m.classId,
      className: m.className || classes.find((c) => c.id === m.classId)?.name || "Lớp học bù",
      start: m.start,
      end: m.end,
      kind: m.sessionKind === "tutoring" ? "tutoring" : "class_makeup",
      attendanceSaved: !!attendance["att_" + key]?.saved,
    });
  }

  return rows.sort((a, b) => a.start.localeCompare(b.start) || a.className.localeCompare(b.className, "vi"));
}

export function classStats(classes: ClassLike[], teachers: TeacherLike[], user: SessionUser) {
  const active = classesInScope(classes, teachers, user).filter(classIsActive);
  return { classCount: active.length, studentCount: active.reduce((n, c) => n + (c.students?.length || 0), 0) };
}

type MakeupState = { absenceRecords?: { status?: string; sourceClassId?: string }[] } | null | undefined;

export function makeupPending(state: MakeupState, classes: ClassLike[], teachers: TeacherLike[], user: SessionUser): number {
  const pending = (state?.absenceRecords || []).filter((a) => (a.status || "pending") === "pending");
  if (canManage(user)) return pending.length;
  const mine = new Set(classesInScope(classes, teachers, user).map((c) => c.id));
  return pending.filter((a) => a.sourceClassId && mine.has(a.sourceClassId)).length;
}

type TuitionState = { monthKey?: string; rollups?: Record<string, { amount?: number }>; payments?: Record<string, { paid?: boolean }> } | null | undefined;

export function tuitionSummary(state: TuitionState) {
  const out = { dueCount: 0, paidCount: 0, unpaidCount: 0, unpaidAmount: 0, totalAmount: 0 };
  if (!state?.rollups) return out;
  for (const [sid, r] of Object.entries(state.rollups)) {
    const amount = Math.max(0, Math.round(Number(r?.amount || 0)));
    if (amount <= 0) continue;
    out.dueCount++;
    out.totalAmount += amount;
    if (state.payments?.[`${state.monthKey}_${sid}`]?.paid) out.paidCount++;
    else {
      out.unpaidCount++;
      out.unpaidAmount += amount;
    }
  }
  return out;
}

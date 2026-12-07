import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { latestVersion, rowsOn } from "@/lib/schedule-versions";

// Time clashes. Several classes may run at the same time; what may not clash is a person:
// a teacher/TA teaching two lessons at once (warned, can be confirmed — e.g. combined classes)
// or a student booked into two lessons at once (refused).

const DAY_LABEL = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
const hm = (v: unknown) => String(v || "").slice(0, 5);
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const dmy = (date: string) => date.split("-").reverse().slice(0, 2).join("/");
export const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) => a.start < b.end && b.start < a.end;
const isTutoring = (c: any) => String(c?.note || "").startsWith("__tutoring_session__");
const isEnded = (c: any) => String(c?.status || "active").toLowerCase() === "ended";
const keyOf = (classId: string, date: string, start: string, end: string) =>
  `${classId}|${date}|${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][weekdayOf(date)]}|${start}-${end}`;

export type Slot = { day: number; start: string; end: string };
export type Busy = { classId: string; className: string; date: string; start: string; end: string; who: string };

/** Lessons on `date` taught by any of `teacherIds` (as teacher or TA), cancelled lessons left out. */
export async function teacherLessonsOn(teacherIds: string[], date: string, names: Map<string, string>): Promise<Busy[]> {
  const ids = teacherIds.filter(Boolean);
  if (!ids.length) return [];
  const sb = supabaseAdmin();
  const day = weekdayOf(date);
  const inList = `(${ids.join(",")})`;
  const [classesRes, makeupRes] = await Promise.all([
    sb.from("official_classes").select("id,name,status,note,start_date,end_date,teacher_id,assistant_teacher_id,official_class_schedules(day_of_week,start_time,end_time,effective_from)")
      .or(`teacher_id.in.${inList},assistant_teacher_id.in.${inList}`),
    sb.from("official_class_makeup_sessions").select("class_id,teacher_id,start_time,end_time,status,official_classes(name,assistant_teacher_id)")
      .eq("makeup_date", date).neq("status", "cancelled"),
  ]);
  if (classesRes.error) throw classesRes.error;
  if (makeupRes.error) throw makeupRes.error;

  const out: Busy[] = [];
  const candidates: Busy[] = [];
  for (const c of classesRes.data || []) {
    if (isEnded(c) || isTutoring(c)) continue;
    if (c.start_date && c.start_date > date) continue;
    if (c.end_date && c.end_date < date) continue;
    const who = names.get(ids.includes(String(c.teacher_id)) ? String(c.teacher_id) : String(c.assistant_teacher_id)) || "Giáo viên";
    for (const s of rowsOn((c as any).official_class_schedules || [], date)) {
      if (Number(s.day_of_week) !== day) continue;
      candidates.push({ classId: String(c.id), className: c.name, date, start: hm(s.start_time), end: hm(s.end_time), who });
    }
  }
  if (candidates.length) {
    const keys = candidates.map((b) => keyOf(b.classId, date, b.start, b.end));
    const { data: cancelled, error } = await sb.from("official_session_cancellations").select("session_key").in("session_key", keys);
    if (error) throw error;
    const off = new Set((cancelled || []).map((r: any) => r.session_key));
    out.push(...candidates.filter((b) => !off.has(keyOf(b.classId, date, b.start, b.end))));
  }
  for (const m of makeupRes.data || []) {
    const cls: any = (m as any).official_classes || {};
    const tid = ids.includes(String(m.teacher_id)) ? String(m.teacher_id) : ids.includes(String(cls.assistant_teacher_id)) ? String(cls.assistant_teacher_id) : "";
    if (!tid) continue;
    out.push({ classId: String(m.class_id), className: cls.name || "Buổi dạy bù", date, start: hm(m.start_time), end: hm(m.end_time), who: names.get(tid) || "Giáo viên" });
  }
  return out;
}

/** Weekly clash of a class schedule with the other active classes of the same teacher/TA. */
export async function weeklyTeacherConflicts(args: { teacherIds: string[]; slots: Slot[]; startDate: string; excludeClassId?: string; names: Map<string, string> }): Promise<string[]> {
  const ids = args.teacherIds.filter(Boolean);
  if (!ids.length || !args.slots.length) return [];
  const inList = `(${ids.join(",")})`;
  const { data, error } = await supabaseAdmin()
    .from("official_classes").select("id,name,status,note,end_date,teacher_id,assistant_teacher_id,official_class_schedules(day_of_week,start_time,end_time,effective_from)")
    .or(`teacher_id.in.${inList},assistant_teacher_id.in.${inList}`);
  if (error) throw error;
  const out: string[] = [];
  for (const c of data || []) {
    if (String(c.id) === args.excludeClassId || isEnded(c) || isTutoring(c)) continue;
    if (c.end_date && args.startDate && c.end_date < args.startDate) continue;
    const people = [c.teacher_id, c.assistant_teacher_id].map(String).filter((id) => ids.includes(id));
    const rows = (c as any).official_class_schedules || [];
    const inForce = new Set([...rowsOn(rows, args.startDate), ...(latestVersion(rows)?.rows || [])]);
    for (const s of inForce) {
      const other = { day: Number(s.day_of_week), start: hm(s.start_time), end: hm(s.end_time) };
      if (args.slots.some((x) => x.day === other.day && overlaps(x, other))) {
        out.push(`${people.map((id) => args.names.get(id) || "Giáo viên").join(", ")} đang dạy ${c.name} · ${DAY_LABEL[other.day]} ${other.start}–${other.end}`);
      }
    }
  }
  return Array.from(new Set(out));
}

export function describeDateConflicts(busy: Busy[], start: string, end: string, excludeClassId?: string): string[] {
  return Array.from(new Set(busy
    .filter((b) => b.classId !== excludeClassId && overlaps(b, { start, end }))
    .map((b) => `${b.who} đang dạy ${b.className} · ${dmy(b.date)} ${b.start}–${b.end}`)));
}

/** Students already in a lesson on `date` overlapping start–end: own class (not cancelled) or another makeup. */
export async function studentClashes(studentIds: string[], date: string, start: string, end: string, ignoreTargetKey?: string): Promise<string[]> {
  const ids = Array.from(new Set(studentIds.filter(Boolean)));
  if (!ids.length) return [];
  const sb = supabaseAdmin();
  const day = weekdayOf(date);
  const [studentsRes, plansRes] = await Promise.all([
    sb.from("official_students").select("id,name,class_id,official_classes(id,name,status,start_date,end_date,official_class_schedules(day_of_week,start_time,end_time,effective_from))").in("id", ids),
    sb.from("official_makeup_plans").select("student_id,target_session_key,target_class_id").in("student_id", ids).eq("status", "scheduled").like("target_session_key", `%|${date}|%`),
  ]);
  if (studentsRes.error) throw studentsRes.error;
  if (plansRes.error) throw plansRes.error;

  const names = new Map((studentsRes.data || []).map((s: any) => [String(s.id), s.name || "Học sinh"]));
  const found: { student: string; classId: string; className: string; start: string; end: string }[] = [];
  for (const s of studentsRes.data || []) {
    const c: any = (s as any).official_classes;
    if (!c || isEnded(c) || (c.start_date && c.start_date > date) || (c.end_date && c.end_date < date)) continue;
    for (const sc of rowsOn(c.official_class_schedules || [], date)) {
      if (Number(sc.day_of_week) !== day) continue;
      const slot = { start: hm(sc.start_time), end: hm(sc.end_time) };
      if (overlaps(slot, { start, end })) found.push({ student: String(s.id), classId: String(c.id), className: c.name, ...slot });
    }
  }
  if (found.length) {
    const keys = found.map((f) => keyOf(f.classId, date, f.start, f.end));
    const { data: cancelled, error } = await sb.from("official_session_cancellations").select("session_key").in("session_key", keys);
    if (error) throw error;
    const off = new Set((cancelled || []).map((r: any) => r.session_key));
    for (let i = found.length - 1; i >= 0; i--) if (off.has(keys[i])) found.splice(i, 1);
  }
  const planClassIds = Array.from(new Set((plansRes.data || []).map((p: any) => String(p.target_class_id))));
  const planClassNames = new Map<string, string>();
  if (planClassIds.length) {
    const { data } = await sb.from("official_classes").select("id,name").in("id", planClassIds);
    for (const c of data || []) planClassNames.set(String(c.id), c.name);
  }
  for (const p of plansRes.data || []) {
    if (p.target_session_key === ignoreTargetKey) continue;
    const [, , , time] = String(p.target_session_key).split("|");
    const [ps, pe] = String(time || "").split("-");
    if (ps && pe && overlaps({ start: ps, end: pe }, { start, end })) {
      found.push({ student: String(p.student_id), classId: String(p.target_class_id), className: `học bù ${planClassNames.get(String(p.target_class_id)) || ""}`.trim(), start: ps, end: pe });
    }
  }
  return Array.from(new Set(found.map((f) => `${names.get(f.student)} đang học ${f.className} · ${dmy(date)} ${f.start}–${f.end}`)));
}

export async function staffNames(ids: string[]) {
  const clean = Array.from(new Set(ids.filter(Boolean)));
  const out = new Map<string, string>();
  if (!clean.length) return out;
  const { data } = await supabaseAdmin().from("official_teachers").select("id,name").in("id", clean);
  for (const t of data || []) out.set(String(t.id), t.name || "Giáo viên");
  return out;
}

export const TEACHER_CONFLICT = "teacher_conflict";
export const STUDENT_CONFLICT = "student_conflict";

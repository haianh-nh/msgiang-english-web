import { supabaseAdmin } from "./supabase";
import { CLASS_WITH_RELATIONS_SELECT, TEACHER_BASE_SELECT } from "./db-selects";
import { rowsOn, versionsOf, vnToday } from "./schedule-versions";

const DAY_KEY_TO_NUM: Record<string, number> = { Sun:0, Mon:1, Tue:2, Wed:3, Thu:4, Fri:5, Sat:6 };
const NUM_TO_DAY_KEY: Record<number, string> = { 0:"Sun", 1:"Mon", 2:"Tue", 3:"Wed", 4:"Thu", 5:"Fri", 6:"Sat" };

export function dayKeyToNum(day: any) {
  const s = String(day ?? "").trim();
  if (s in DAY_KEY_TO_NUM) return DAY_KEY_TO_NUM[s];
  const n = Number(s);
  if (!Number.isNaN(n) && n >= 0 && n <= 6) return n;
  const lower = s.toLowerCase();
  if (["monday","mon","thu 2","thứ 2","2"].includes(lower)) return 1;
  if (["tuesday","tue","thu 3","thứ 3","3"].includes(lower)) return 2;
  if (["wednesday","wed","thu 4","thứ 4","4"].includes(lower)) return 3;
  if (["thursday","thu","thu 5","thứ 5","5"].includes(lower)) return 4;
  if (["friday","fri","thu 6","thứ 6","6"].includes(lower)) return 5;
  if (["saturday","sat","thu 7","thứ 7","7"].includes(lower)) return 6;
  if (["sunday","sun","cn","chủ nhật","chu nhat","0"].includes(lower)) return 0;
  return 1;
}

export function numToDayKey(n: any) {
  return NUM_TO_DAY_KEY[Number(n)] || "Mon";
}

export function gradeOf(name: string) {
  const cleaned = String(name || "").trim();
  let m = cleaned.match(/^G\s*(\d+)\s*\./i);
  if (m) return `G${m[1]}`;
  m = cleaned.match(/^(\d+)\s*\./);
  if (m) return `G${m[1]}`;
  if (/^GK/i.test(cleaned)) return "GK";
  return "Other";
}

export function scheduleText(schedules: any[] = []) {
  return [...schedules]
    .sort((a:any,b:any)=>(a.sort_order||0)-(b.sort_order||0))
    .map((s:any) => `${String(s.start_time).slice(0,5).replace(":","h")} - ${String(s.end_time).slice(0,5).replace(":","h")} ${numToDayKey(s.day_of_week)}`)
    .join("; ");
}

/** Start before end, and no two lessons of the same day overlapping (not only exact duplicates). */
export function scheduleOverlapError(schedules: any[]): string {
  const rows = schedules.map((s: any) => ({ day: Number(s.day_of_week), start: String(s.start_time).slice(0, 5), end: String(s.end_time).slice(0, 5) }));
  for (const r of rows) if (r.start >= r.end) return "Giờ bắt đầu phải nhỏ hơn giờ kết thúc";
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i], b = rows[j];
      if (a.day === b.day && a.start < b.end && b.start < a.end) return "Hai buổi học cùng thứ không được trùng hoặc chồng giờ nhau.";
    }
  }
  return "";
}

export function toV48Class(c: any, options: { includeTuition?: boolean } = {}) {
  const includeTuition = options.includeTuition !== false;
  const students = (c.official_students || c.students || []).map((s:any) => {
    const student: any = {
      id: s.id,
      name: s.name,
      contact: [s.parent_phone, s.note].filter(Boolean).join(" • ") || "Chưa có",
      parentName: s.parent_name || "",
      parentPhone: s.parent_phone || "",
      contactInfo: s.contact || "",
      note: s.note || "",
      studyNote: s.study_note || "",
    };
    if (includeTuition) {
      student.enrollmentStartDate = s.enrollment_start_date || "";
      student.tuitionRegularStartMonth = s.tuition_regular_start_month || "";
    }
    return student;
  });

  const teacher = c.official_teachers || c.teacher || null;
  const assistant = c.assistant_teacher || c.official_assistant_teacher || null;
  return {
    id: c.id,
    name: c.name,
    teacher: teacher?.name || c.teacher_name || "",
    teacherId: teacher?.id || c.teacher_id || null,
    taId: assistant?.id || c.assistant_teacher_id || null,
    ta: assistant?.name || c.assistant_name || "",
    // time = the schedule in force today; scheduleVersions lists every version (from "" = since the start).
    time: scheduleText(rowsOn(c.official_class_schedules || c.schedules || [], vnToday())),
    scheduleVersions: versionsOf(c.official_class_schedules || c.schedules || []).map((v) => ({ from: v.from, time: scheduleText(v.rows) })),
    month: "",
    students,
    status: c.status || "active",
    startDate: c.start_date || "2026-06-01",
    endDate: c.end_date || "",
    createdAt: c.created_at || "",
    grade: c.grade || gradeOf(c.name),
    note: c.note || "",
    oneOnOne: !!c.is_one_on_one,
  };
}

export async function ensureTeacherByName(name: string, phone?: string): Promise<any> {
  const supabase = supabaseAdmin();
  const clean = String(name || "").trim();
  if (!clean) return null;

  let q = supabase.from("official_teachers").select(TEACHER_BASE_SELECT).ilike("name", clean).limit(1);
  const { data: found } = await q;
  if (found && found[0]) return found[0];

  const { data, error } = await supabase
    .from("official_teachers")
    .insert({ name: clean, phone: phone || null, status: "active" })
    .select(TEACHER_BASE_SELECT)
    .single();

  if (error) throw error;
  return data;
}


function userRoles(user: any) {
  return Array.isArray(user?.roles) ? user.roles : [];
}

function canManageClasses(user: any) {
  const roles = userRoles(user);
  return roles.includes("admin") || roles.includes("manager") || roles.includes("receptionist");
}

function normalizeTeacherPhone(value: any) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  if (raw === "admin") return raw;
  return raw.replace(/\D/g, "");
}

function teacherIdentityRank(row: any) {
  const active = String(row?.status || "active").toLowerCase() === "active" ? 1 : 0;
  const updated = Date.parse(String(row?.updated_at || row?.created_at || "")) || 0;
  return { active, updated };
}

/**
 * Return every teacher row that can legitimately represent the logged-in user.
 *
 * Older production data may contain more than one official_teachers row for the
 * same account. Using maybeSingle() made those users impossible to resolve and
 * caused attendance saves to be rejected even though the weekly schedule could
 * still be visible through the schedule RPC. Keep all matching IDs for permission
 * checks and expose the best active row as the canonical teacher.
 */
export async function teacherIdentitiesForUser(user: any): Promise<any[]> {
  if (!user?.id && !user?.phone) return [];
  const supabase = supabaseAdmin();
  const rows: any[] = [];

  if (user?.id) {
    const { data, error } = await supabase
      .from("official_teachers")
      .select("id,user_id,name,phone,status,updated_at,created_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false, nullsFirst: false })
      .limit(20);
    if (error) throw error;
    rows.push(...(data || []));
  }

  const phone = normalizeTeacherPhone(user?.phone);
  if (phone) {
    const { data, error } = await supabase
      .from("official_teachers")
      .select("id,user_id,name,phone,status,updated_at,created_at")
      .eq("phone", phone)
      .order("updated_at", { ascending: false, nullsFirst: false })
      .limit(20);
    if (error) throw error;
    rows.push(...(data || []));

    // Very old teacher rows may contain spaces/dashes in phone numbers. Only use
    // this broader fallback when the indexed exact lookup found nothing.
    if (!(data || []).length) {
      const { data: legacyRows, error: legacyError } = await supabase
        .from("official_teachers")
        .select("id,user_id,name,phone,status,updated_at,created_at")
        .not("phone", "is", null)
        .limit(500);
      if (legacyError) throw legacyError;
      rows.push(...(legacyRows || []).filter((row: any) => normalizeTeacherPhone(row?.phone) === phone));
    }
  }

  // Imported classes from early versions could point to one name-only teacher
  // row, while the later login account created a second linked row. Include the
  // old row only when there is exactly one unlinked, phone-less exact-name match;
  // this avoids granting access when two different teachers share a name.
  const name = String(user?.name || "").trim();
  if (name) {
    const { data: nameRows, error: nameError } = await supabase
      .from("official_teachers")
      .select("id,user_id,name,phone,status,updated_at,created_at")
      .eq("name", name)
      .limit(20);
    if (nameError) throw nameError;
    const safeLegacyNameRows = (nameRows || []).filter((row: any) => !row?.user_id && !normalizeTeacherPhone(row?.phone));
    if (safeLegacyNameRows.length === 1) rows.push(safeLegacyNameRows[0]);
  }

  const unique = Array.from(new Map(rows.filter((row) => row?.id).map((row) => [String(row.id), row])).values());
  unique.sort((a: any, b: any) => {
    const ra = teacherIdentityRank(a);
    const rb = teacherIdentityRank(b);
    return rb.active - ra.active || rb.updated - ra.updated || String(a.id).localeCompare(String(b.id));
  });
  return unique;
}

export async function teacherForUser(user: any): Promise<any> {
  const rows = await teacherIdentitiesForUser(user);
  return rows[0] || null;
}

const CLASS_SELECT_V48 = CLASS_WITH_RELATIONS_SELECT;

export async function fetchClassesV48(user?: any) {
  const supabase = supabaseAdmin();

  if (user && !canManageClasses(user)) {
    const teacherRows = await teacherIdentitiesForUser(user);
    const teacherIds = Array.from(new Set(teacherRows.map((row: any) => String(row?.id || "")).filter(Boolean)));
    if (!teacherIds.length) return [];

    const activeClassFilter = "status.is.null,status.eq.active";
    const assignmentFilter = `teacher_id.in.(${teacherIds.join(",")}),assistant_teacher_id.in.(${teacherIds.join(",")})`;

    const [mainRes, makeupRowsRes, subRowsRes] = await Promise.all([
      supabase
        .from("official_classes")
        .select(CLASS_SELECT_V48)
        .or(assignmentFilter)
        .or(activeClassFilter)
        .or("note.is.null,note.not.like.__tutoring_session__%")
        .order("name", { ascending: true }),
      supabase
        .from("official_class_makeup_sessions")
        .select("class_id")
        .in("teacher_id", teacherIds)
        .neq("status", "cancelled"),
      // Classes where this person covers a lesson (dạy thay).
      supabase
        .from("official_session_substitutions")
        .select("class_id")
        .in("substitute_teacher_id", teacherIds),
    ]);

    if (mainRes.error) throw mainRes.error;
    if (makeupRowsRes.error) throw makeupRowsRes.error;
    if (subRowsRes.error) throw subRowsRes.error;

    const mainClasses = mainRes.data || [];
    const ownedIds = new Set(mainClasses.map((c:any)=>String(c.id)));
    const makeupClassIds = Array.from(
      new Set([...(makeupRowsRes.data || []), ...(subRowsRes.data || [])].map((r:any)=>String(r.class_id || "")).filter(Boolean))
    ).filter(id=>!ownedIds.has(id));

    let makeupClasses: any[] = [];
    if (makeupClassIds.length) {
      const { data, error } = await supabase
        .from("official_classes")
        .select(CLASS_SELECT_V48)
        .in("id", makeupClassIds)
        .or(activeClassFilter)
        .or("note.is.null,note.not.like.__tutoring_session__%")
        .order("name", { ascending: true });
      if (error) throw error;
      makeupClasses = data || [];
    }

    return [...mainClasses, ...makeupClasses].map((c:any)=>toV48Class(c, { includeTuition: false }));
  }

  const { data: classes, error } = await supabase
    .from("official_classes")
    .select(CLASS_SELECT_V48)
    .or("note.is.null,note.not.like.__tutoring_session__%")
    .order("name", { ascending: true });

  if (error) throw error;
  const includeTuition = !user || userRoles(user).some((role)=>role === "admin" || role === "manager");
  return (classes || []).map((c:any)=>toV48Class(c, { includeTuition }));
}

export async function fetchTeachersV48() {
  const { data, error } = await supabaseAdmin()
    .from("official_teachers")
    .select("id,user_id,name,phone,email,status,note, official_users:user_id(id,phone,email,roles,status,must_change_password)")
    .order("name", { ascending: true });

  if (error) throw error;
  return (data || []).map((t:any)=>{
    const user = Array.isArray(t.official_users) ? t.official_users[0] : t.official_users;
    return {
      id: t.id,
      userId: t.user_id || user?.id || "",
      name: t.name,
      phone: t.phone || user?.phone || "",
      email: t.email || user?.email || "",
      roles: Array.isArray(user?.roles) ? user.roles : ["teacher"],
      status: t.status || user?.status || "active",
      mustChangePassword: !!user?.must_change_password,
      note: t.note || "",
    };
  });
}

export function normalizeScheduleInput(schedules: any[], fallbackTime?: string) {
  const rows = Array.isArray(schedules) ? schedules : [];
  return rows
    .filter((s:any)=>s && (s.day || s.dayKey || s.day_of_week || s.start || s.start_time))
    .map((s:any, idx:number)=>({
      day_of_week: dayKeyToNum(s.day ?? s.dayKey ?? s.day_of_week),
      start_time: String(s.start || s.start_time || "17:00").slice(0,5),
      end_time: String(s.end || s.end_time || "18:30").slice(0,5),
      sort_order: idx + 1,
    }));
}

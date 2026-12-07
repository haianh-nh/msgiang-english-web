import "server-only";
import { supabaseAdmin } from "@/lib/supabase";

export type SubRole = "teacher" | "ta";
export type SubstitutionMap = Record<string, { teacher?: { id: string; name: string }; ta?: { id: string; name: string } }>;

function parseKey(key: string) {
  const [classId, date, day, time] = String(key || "").split("|");
  const [start, end] = String(time || "").split("-");
  if (!classId || !/^\d{4}-\d{2}-\d{2}$/.test(date || "") || !/^\d{2}:\d{2}$/.test(start || "") || !/^\d{2}:\d{2}$/.test(end || "") || !day) return null;
  return { classId, date, day, start, end };
}

/** Who teaches / assists this lesson without any substitution. */
export async function originalStaff(sessionKey: string) {
  const k = parseKey(sessionKey);
  if (!k) return { error: "Mã buổi học không hợp lệ." };
  const sb = supabaseAdmin();
  const [clsRes, makeupRes, cancelRes] = await Promise.all([
    sb.from("official_classes").select("id,teacher_id,assistant_teacher_id,status").eq("id", k.classId).maybeSingle(),
    sb.from("official_class_makeup_sessions").select("teacher_id,start_time,end_time,status").eq("class_id", k.classId).eq("makeup_date", k.date).neq("status", "cancelled"),
    sb.from("official_session_cancellations").select("session_key").eq("session_key", sessionKey).limit(1),
  ]);
  if (clsRes.error || makeupRes.error || cancelRes.error) return { error: (clsRes.error || makeupRes.error || cancelRes.error)!.message };
  if (!clsRes.data) return { error: "Không tìm thấy lớp." };
  if ((cancelRes.data || []).length) return { error: "Buổi này đã cho nghỉ, không đặt dạy thay được." };
  const makeup = (makeupRes.data || []).find((m: any) => String(m.start_time).slice(0, 5) === k.start && String(m.end_time).slice(0, 5) === k.end);
  return {
    key: k,
    teacher: String((makeup ? makeup.teacher_id : clsRes.data.teacher_id) || ""),
    ta: String(clsRes.data.assistant_teacher_id || ""),
  };
}


/** Substitutions of lessons dated start..end (inclusive), keyed by session key, with names. */
export async function substitutionsInRange(start: string, end: string): Promise<SubstitutionMap> {
  const sb = supabaseAdmin();
  const { data, error } = await sb.from("official_session_substitutions")
    .select("session_key,role,substitute_teacher_id,official_teachers!official_session_substitutions_substitute_teacher_id_fkey(name)")
    .gte("session_date", start).lte("session_date", end);
  if (error) throw error;
  const out: SubstitutionMap = {};
  for (const r of data || []) {
    const name = (r as any).official_teachers?.name || "";
    out[r.session_key] = { ...(out[r.session_key] || {}), [r.role as SubRole]: { id: String(r.substitute_teacher_id), name } };
  }
  return out;
}

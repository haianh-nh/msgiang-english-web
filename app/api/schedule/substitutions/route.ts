import { NextRequest, NextResponse } from "next/server";
import { canManage, requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { describeDateConflicts, staffNames, TEACHER_CONFLICT, teacherLessonsOn } from "@/lib/server/conflicts";
import { originalStaff } from "@/lib/server/substitutions";

// Dạy thay: someone else teaches (or assists) one lesson. Pay hours move from the
// original person to the substitute; the class itself does not change.

type Role = "teacher" | "ta";
const ROLE_LABEL: Record<Role, string> = { teacher: "giáo viên", ta: "TA" };

export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Chỉ Admin, Quản lí, Lễ tân được đặt dạy thay." }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const sessionKey = String(body.sessionKey || "");
  const role: Role = body.role === "ta" ? "ta" : "teacher";
  const substitute = String(body.substituteTeacherId || "");
  if (!substitute) return NextResponse.json({ error: "Chọn người dạy thay." }, { status: 400 });

  const orig = await originalStaff(sessionKey);
  if ("error" in orig) return NextResponse.json({ error: orig.error }, { status: 400 });
  const sb = supabaseAdmin();

  const { data: person } = await sb.from("official_teachers").select("id,status").eq("id", substitute).maybeSingle();
  if (!person) return NextResponse.json({ error: "Không tìm thấy nhân viên." }, { status: 400 });
  if (substitute === orig[role]) return NextResponse.json({ error: `Người này đang là ${ROLE_LABEL[role]} của buổi, không cần dạy thay.` }, { status: 400 });

  // The other role, after its own substitution, must be someone else.
  const other: Role = role === "teacher" ? "ta" : "teacher";
  const { data: otherSub } = await sb.from("official_session_substitutions").select("substitute_teacher_id").eq("session_key", sessionKey).eq("role", other).maybeSingle();
  const otherPerson = String(otherSub?.substitute_teacher_id || orig[other] || "");
  if (otherPerson && otherPerson === substitute) {
    return NextResponse.json({ error: "Một người không thể vừa là giáo viên vừa là TA của cùng buổi." }, { status: 400 });
  }

  if (!body.confirmTeacherConflicts) {
    try {
      const names = await staffNames([substitute]);
      const conflicts = describeDateConflicts(await teacherLessonsOn([substitute], orig.key.date, names), orig.key.start, orig.key.end, orig.key.classId);
      if (conflicts.length) return NextResponse.json({ error: "Người dạy thay bị trùng giờ với buổi khác.", code: TEACHER_CONFLICT, conflicts }, { status: 409 });
    } catch (e: any) {
      return NextResponse.json({ error: e.message || "Không kiểm tra được lịch trùng" }, { status: 500 });
    }
  }

  const { error } = await sb.from("official_session_substitutions").upsert({
    session_key: sessionKey, role, class_id: orig.key.classId, session_date: orig.key.date,
    original_teacher_id: orig[role] || null, substitute_teacher_id: substitute, created_by: user.id, created_at: new Date().toISOString(),
  }, { onConflict: "session_key,role" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Chỉ Admin, Quản lí, Lễ tân được bỏ dạy thay." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const role: Role = body.role === "ta" ? "ta" : "teacher";
  const { error } = await supabaseAdmin().from("official_session_substitutions").delete().eq("session_key", String(body.sessionKey || "")).eq("role", role);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

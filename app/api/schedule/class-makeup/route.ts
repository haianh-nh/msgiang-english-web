import { NextRequest, NextResponse } from "next/server";
import { requireUser, canManage } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { checkMakeupSlot } from "@/lib/server/attendance-guard";
import { describeDateConflicts, staffNames, TEACHER_CONFLICT, teacherLessonsOn } from "@/lib/server/conflicts";

export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền xếp lịch dạy bù" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  if (!body.sourceSessionKey || !body.classId || !body.date) {
    return NextResponse.json({ error: "Thiếu thông tin lịch dạy bù" }, { status: 400 });
  }

  const teacherId = String(body.teacherId || body.teacher_id || "").trim() || null;
  if (!teacherId) return NextResponse.json({ error: "Chọn giáo viên dạy bù" }, { status: 400 });
  const slot = checkMakeupSlot(body);
  if ("error" in slot) return NextResponse.json({ error: slot.error }, { status: 400 });

  const supabase = supabaseAdmin();
  // A class makeup always replaces a cancelled lesson of the same class.
  const { data: cancel, error: cancelErr } = await supabase
    .from("official_session_cancellations").select("session_key, class_id").eq("session_key", String(body.sourceSessionKey)).maybeSingle();
  if (cancelErr) return NextResponse.json({ error: cancelErr.message }, { status: 500 });
  if (!cancel || String(cancel.class_id) !== String(body.classId)) {
    return NextResponse.json({ error: "Chỉ xếp dạy bù cho buổi đã cho nghỉ của chính lớp này." }, { status: 409 });
  }

  if (!body.confirmTeacherConflicts) {
    try {
      const names = await staffNames([teacherId]);
      const conflicts = describeDateConflicts(await teacherLessonsOn([teacherId], slot.date, names), slot.start, slot.end, String(body.classId));
      if (conflicts.length) return NextResponse.json({ error: "Giáo viên bị trùng giờ với buổi khác.", code: TEACHER_CONFLICT, conflicts }, { status: 409 });
    } catch (e: any) {
      return NextResponse.json({ error: e.message || "Không kiểm tra được lịch trùng" }, { status: 500 });
    }
  }

  // Moving a makeup lesson that was already taught would leave its attendance on a lesson that no longer exists.
  const { data: existing, error: existingErr } = await supabase
    .from("official_class_makeup_sessions")
    .select("class_id, makeup_date, day_key, start_time, end_time, status")
    .eq("source_session_key", String(body.sourceSessionKey))
    .neq("status", "cancelled")
    .maybeSingle();
  if (existingErr) return NextResponse.json({ error: existingErr.message }, { status: 500 });
  if (existing) {
    const oldKey = makeupAttendanceSessionKey(existing);
    const newKey = `${body.classId}|${slot.date}|${slot.day}|${slot.start}-${slot.end}`;
    if (oldKey !== newKey) {
      const { data: attended, error: attErr } = await supabase
        .from("official_attendance_sessions").select("session_key").eq("session_key", oldKey).eq("saved", true).limit(1);
      if (attErr) return NextResponse.json({ error: attErr.message }, { status: 500 });
      if ((attended || []).length) {
        return NextResponse.json({ error: "Buổi dạy bù này đã được điểm danh, không thể đổi ngày giờ." }, { status: 409 });
      }
    }
  }

  const { data, error } = await supabase
    .from("official_class_makeup_sessions")
    .upsert({
      source_session_key: String(body.sourceSessionKey),
      class_id: String(body.classId),
      teacher_id: teacherId,
      makeup_date: slot.date,
      day_key: slot.day,
      start_time: slot.start,
      end_time: slot.end,
      reason: String(body.reason || "Dạy bù").slice(0, 500),
      status: "active",
      created_by: user.id,
      updated_at: new Date().toISOString(),
    }, { onConflict: "source_session_key" })
    .select("*, makeup_teacher:teacher_id(id,name)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    ok: true,
    classMakeup: {
      id: data.id,
      classId: data.class_id,
      sourceSessionKey: data.source_session_key,
      teacherId: data.teacher_id || null,
      teacher: data.makeup_teacher?.name || body.teacherName || "",
      date: data.makeup_date,
      day: data.day_key,
      start: String(data.start_time || "").slice(0, 5),
      end: String(data.end_time || "").slice(0, 5),
      reason: data.reason,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    },
  });
}


function makeupAttendanceSessionKey(row: any) {
  const start = String(row.start_time || "").slice(0, 5);
  const end = String(row.end_time || "").slice(0, 5);
  return `${row.class_id}|${row.makeup_date}|${row.day_key}|${start}-${end}`;
}

export async function DELETE(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền hủy lịch dạy bù" }, { status: 403 });

  const url = new URL(req.url);
  const sourceSessionKey = String(url.searchParams.get("sourceSessionKey") || "");
  if (!sourceSessionKey) return NextResponse.json({ error: "Thiếu sourceSessionKey" }, { status: 400 });

  const supabase = supabaseAdmin();

  const { data: rows, error: findError } = await supabase
    .from("official_class_makeup_sessions")
    .select("id, class_id, source_session_key, makeup_date, day_key, start_time, end_time, status")
    .eq("source_session_key", sourceSessionKey)
    .neq("status", "cancelled");

  if (findError) return NextResponse.json({ error: findError.message }, { status: 500 });

  const activeRows = rows || [];
  if (!activeRows.length) return NextResponse.json({ ok: true, cancelled: false });

  const attendanceKeys = activeRows.map(makeupAttendanceSessionKey).filter(Boolean);
  if (attendanceKeys.length) {
    const { data: attended, error: attError } = await supabase
      .from("official_attendance_sessions")
      .select("session_key, saved")
      .in("session_key", attendanceKeys)
      .eq("saved", true)
      .limit(1);

    if (attError) return NextResponse.json({ error: attError.message }, { status: 500 });
    if ((attended || []).length) {
      return NextResponse.json({
        error: "Buổi dạy bù này đã có điểm danh, không thể hủy dạy bù."
      }, { status: 409 });
    }
  }

  const { error } = await supabase
    .from("official_class_makeup_sessions")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("source_session_key", sourceSessionKey)
    .neq("status", "cancelled");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    ok: true,
    cancelled: true,
    sourceSessionKey,
    cancelledIds: activeRows.map((r:any)=>r.id),
  });
}

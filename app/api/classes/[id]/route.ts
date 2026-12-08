import { NextRequest, NextResponse } from "next/server";
import { requireUser, canManage, canTuition } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { ensureTeacherByName, gradeOf, normalizeScheduleInput, scheduleOverlapError, toV48Class } from "@/lib/classes";
import { CLASS_WITH_RELATIONS_SELECT } from "@/lib/db-selects";
import { verifyPassword } from "@/lib/password";
import { latestVersion } from "@/lib/schedule-versions";

const dmy = (d: string) => d.split("-").reverse().join("/");
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
import { staffNames, TEACHER_CONFLICT, weeklyTeacherConflicts } from "@/lib/server/conflicts";

function scheduleSignature(schedules: any[] = []) {
  return normalizeScheduleInput(schedules)
    .map((s:any)=>`${s.day_of_week}|${String(s.start_time).slice(0,5)}|${String(s.end_time).slice(0,5)}`)
    .sort()
    .join(";");
}

function futureMakeupTarget(targetSessionKey: any) {
  const parts = String(targetSessionKey || "").split("|");
  if (parts.length < 4) return true;
  const date = parts[1];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return true;
  return date >= new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // Vietnam today
}

async function teacherRefFromIdOrName(id: any, name: any): Promise<any> {
  const supabase = supabaseAdmin();
  const cleanId = String(id || "").trim();
  if (cleanId) {
    const { data, error } = await supabase.from("official_teachers").select("id,name").eq("id", cleanId).maybeSingle();
    if (error) throw error;
    if (data?.id) return data;
  }
  const cleanName = String(name || "").trim();
  if (cleanName) return await ensureTeacherByName(cleanName);
  return null;
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền sửa lớp" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(()=>({}));
  const supabase = supabaseAdmin();

  const { data: current, error: currentError } = await supabase
    .from("official_classes")
    .select("id,name,status,teacher_id,assistant_teacher_id,start_date")
    .eq("id", id)
    .maybeSingle();

  if (currentError) return NextResponse.json({ error: currentError.message }, { status: 500 });
  if (!current) return NextResponse.json({ error: "Không tìm thấy lớp" }, { status: 404 });

  // V20M: Lớp đã kết thúc bị khóa hoàn toàn, không cho PATCH bất kỳ thông tin nào.
  if (String(current.status || "active").toLowerCase() === "ended") {
    return NextResponse.json({ error: "Lớp đã kết thúc, không thể chỉnh sửa." }, { status: 409 });
  }

  const update: any = {};

  if (body.name !== undefined) {
    const name = String(body.name || "").trim();
    if (!name) return NextResponse.json({ error: "Tên lớp không được trống" }, { status: 400 });

    const { data: duplicate, error: duplicateError } = await supabase
      .from("official_classes")
      .select("id,status")
      .ilike("name", name)
      .neq("id", id)
      .or("status.is.null,status.neq.ended")
      .limit(1);

    if (duplicateError) return NextResponse.json({ error: duplicateError.message }, { status: 500 });
    if ((duplicate || []).length) {
      return NextResponse.json({ error: "Tên lớp đang học đã tồn tại. Vui lòng chọn tên khác." }, { status: 409 });
    }

    update.name = name;
    update.grade = gradeOf(name);
  }

  if (body.status !== undefined) update.status = String(body.status);
  if (body.startDate !== undefined || body.start_date !== undefined) update.start_date = body.startDate || body.start_date;
  if (body.endDate !== undefined || body.end_date !== undefined) update.end_date = body.endDate || body.end_date || null;
  if (body.note !== undefined) update.note = String(body.note || "").trim() || null;
  if (body.oneOnOne !== undefined) update.is_one_on_one = !!body.oneOnOne;

  if (body.teacherId !== undefined || body.teacher_id !== undefined || body.teacherName !== undefined || body.teacher !== undefined) {
    const teacher = await teacherRefFromIdOrName(body.teacherId || body.teacher_id, body.teacherName || body.teacher);
    update.teacher_id = teacher?.id || null;
  }

  if (body.assistantTeacherId !== undefined || body.taId !== undefined || body.assistant_teacher_id !== undefined || body.assistantName !== undefined || body.ta !== undefined) {
    const assistant = await teacherRefFromIdOrName(body.assistantTeacherId || body.taId || body.assistant_teacher_id, body.assistantName || body.ta);
    update.assistant_teacher_id = assistant?.id || null;
    update.assistant_name = assistant?.name || String(body.assistantName || body.ta || "").trim() || null;
  }

  const nextTeacherId = update.teacher_id !== undefined ? update.teacher_id : current.teacher_id;
  const nextAssistantTeacherId = update.assistant_teacher_id !== undefined ? update.assistant_teacher_id : current.assistant_teacher_id;
  if (nextTeacherId && nextAssistantTeacherId && String(nextTeacherId) === String(nextAssistantTeacherId)) {
    return NextResponse.json({ error: "Giáo viên chính và TA không nên là cùng một người." }, { status: 400 });
  }

  let normalizedSchedules: any[] | null = null;
  let scheduleWasChanged = false;
  let effectiveFrom = "";
  if (Array.isArray(body.schedules)) {
    normalizedSchedules = normalizeScheduleInput(body.schedules);
    if (!normalizedSchedules.length) {
      return NextResponse.json({ error: "Lịch học không hợp lệ" }, { status: 400 });
    }

    const scheduleProblem = scheduleOverlapError(normalizedSchedules);
    if (scheduleProblem) return NextResponse.json({ error: scheduleProblem }, { status: 400 });

    const { data: oldSchedules, error: oldScheduleError } = await supabase
      .from("official_class_schedules")
      .select("id,day_of_week,start_time,end_time,sort_order,effective_from")
      .eq("class_id", id)
      .order("sort_order", { ascending: true });

    if (oldScheduleError) return NextResponse.json({ error: oldScheduleError.message }, { status: 500 });

    // Compare with the newest version: that is what the edit form showed.
    const scheduleChanged = scheduleSignature(latestVersion(oldSchedules || [])?.rows || []) !== scheduleSignature(normalizedSchedules);
    scheduleWasChanged = scheduleChanged;
    if (scheduleChanged) {
      const classStart = String(update.start_date || current.start_date || "").slice(0, 10);
      const from = /^\d{4}-\d{2}-\d{2}$/.test(String(body.scheduleEffectiveFrom || "")) ? String(body.scheduleEffectiveFrom) : "";
      // From the class start (or no date) the new schedule simply replaces the old one.
      effectiveFrom = from && from > classStart ? from : "";

      if (effectiveFrom) {
        const { data: lastAtt, error: lastErr } = await supabase
          .from("official_attendance_sessions").select("session_date")
          .eq("class_id", id).eq("session_type", "regular").eq("saved", true).gte("session_date", effectiveFrom)
          .order("session_date", { ascending: false }).limit(1);
        if (lastErr) return NextResponse.json({ error: lastErr.message }, { status: 500 });
        if ((lastAtt || []).length) {
          const last = String(lastAtt![0].session_date).slice(0, 10);
          return NextResponse.json({
            error: `Lớp đã điểm danh theo lịch cũ đến ngày ${dmy(last)}. Lịch mới chỉ áp dụng được từ ngày ${dmy(addDays(last, 1))} trở đi.`,
          }, { status: 409 });
        }
        const { data: cancels, error: cancelErr } = await supabase
          .from("official_session_cancellations").select("session_date").eq("class_id", id).gte("session_date", effectiveFrom).limit(1);
        if (cancelErr) return NextResponse.json({ error: cancelErr.message }, { status: 500 });
        if ((cancels || []).length) {
          return NextResponse.json({
            error: `Lớp có buổi cho nghỉ ngày ${dmy(String(cancels![0].session_date).slice(0, 10))} theo lịch cũ. Hãy mở lại buổi đó trước, hoặc chọn ngày áp dụng sau buổi đó.`,
          }, { status: 409 });
        }
      }

      const { data: plans, error: planError } = await supabase
        .from("official_makeup_plans")
        .select("id,target_session_key,status")
        .eq("target_class_id", id)
        .neq("status", "cancelled");

      if (planError) return NextResponse.json({ error: planError.message }, { status: 500 });

      const hasFutureMakeup = (plans || []).some((p: any) => {
        const date = String(p.target_session_key || "").split("|")[1] || "";
        return effectiveFrom ? date >= effectiveFrom : futureMakeupTarget(p.target_session_key);
      });
      if (hasFutureMakeup) {
        return NextResponse.json({
          error: "Lớp đang có học sinh học bù đã xếp vào buổi theo lịch cũ. Hãy hủy/xử lý học bù trước khi đổi lịch học.",
        }, { status: 409 });
      }
    }
  }

  // Only warn about what this edit changes, so editing a note does not re-raise an accepted clash.
  const staffChanged = String(nextTeacherId || "") !== String(current.teacher_id || "") || String(nextAssistantTeacherId || "") !== String(current.assistant_teacher_id || "");
  if (!body.confirmTeacherConflicts && (staffChanged || scheduleWasChanged)) {
    let slots = normalizedSchedules;
    if (!slots) {
      const { data: cur } = await supabase.from("official_class_schedules").select("day_of_week,start_time,end_time,effective_from").eq("class_id", id);
      slots = latestVersion(cur || [])?.rows || [];
    }
    const staff = [nextTeacherId, nextAssistantTeacherId].map((x) => String(x || "")).filter(Boolean);
    const conflicts = await weeklyTeacherConflicts({
      teacherIds: staff, excludeClassId: id, names: await staffNames(staff),
      startDate: effectiveFrom || update.start_date || new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10),
      slots: slots.map((s: any) => ({ day: Number(s.day_of_week), start: String(s.start_time).slice(0, 5), end: String(s.end_time).slice(0, 5) })),
    });
    if (conflicts.length) return NextResponse.json({ error: "Giáo viên bị trùng giờ với lớp khác.", code: TEACHER_CONFLICT, conflicts }, { status: 409 });
  }

  const { error } = await supabase.from("official_classes").update(update).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  if (normalizedSchedules && scheduleWasChanged) {
    // Dated change: keep earlier versions, replace any version starting on/after that date.
    // Undated change: the new schedule applies from the class start.
    const del = supabase.from("official_class_schedules").delete().eq("class_id", id);
    const { error: de } = effectiveFrom ? await del.gte("effective_from", effectiveFrom) : await del;
    if (de) return NextResponse.json({ error: de.message }, { status: 500 });
    const { error: se } = await supabase.from("official_class_schedules").insert(
      normalizedSchedules.map((s: any) => ({ ...s, class_id: id, effective_from: effectiveFrom || null }))
    );
    if (se) return NextResponse.json({ error: se.message }, { status: 500 });
  }

  const { data: full, error: fe } = await supabase
    .from("official_classes")
    .select(CLASS_WITH_RELATIONS_SELECT)
    .eq("id", id)
    .single();

  if (fe) return NextResponse.json({ error: fe.message }, { status: 500 });

  await supabase
    .from("official_v48_state")
    .delete()
    .neq("user_id", "00000000-0000-0000-0000-000000000000");

  return NextResponse.json({ ok: true, class: toV48Class(full, { includeTuition: canTuition(user) }) });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền xóa lớp" }, { status: 403 });

  const { id } = await params;
  const supabase = supabaseAdmin();

  // Deleting a class removes its students, attendance, makeups and tuition status for good.
  // The old screen compared the password in the browser; check it here instead.
  const body = await req.json().catch(() => ({}));
  const password = String(body?.password || "");
  if (!password) return NextResponse.json({ error: "Nhập mật khẩu của bạn để xác nhận xóa lớp" }, { status: 400 });
  const { data: me, error: meError } = await supabase.from("official_users").select("password_hash").eq("id", user.id).maybeSingle();
  if (meError) return NextResponse.json({ error: meError.message }, { status: 500 });
  if (!me?.password_hash || !(await verifyPassword(password, me.password_hash))) {
    return NextResponse.json({ error: "Mật khẩu xác nhận không đúng" }, { status: 403 });
  }

  const { data: classRow, error: classError } = await supabase
    .from("official_classes")
    .select("id, name, status")
    .eq("id", id)
    .maybeSingle();

  if (classError) return NextResponse.json({ error: classError.message }, { status: 500 });
  if (!classRow) return NextResponse.json({ error: "Không tìm thấy lớp" }, { status: 404 });
  if (String(classRow.status || "active").toLowerCase() === "ended") {
    return NextResponse.json({ error: "Lớp đã kết thúc, không thể xóa hoặc chỉnh sửa." }, { status: 409 });
  }

  const { data: students, error: studentsError } = await supabase
    .from("official_students")
    .select("id")
    .eq("class_id", id);

  if (studentsError) return NextResponse.json({ error: studentsError.message }, { status: 500 });

  const studentIds = (students || []).map((s: any) => String(s.id)).filter(Boolean);
  const cleanupErrors: string[] = [];

  async function cleanup(label: string, query: any) {
    const { error } = await query;
    if (error) cleanupErrors.push(`${label}: ${error.message}`);
  }

  await cleanup("attendance_sessions", supabase.from("official_attendance_sessions").delete().eq("class_id", id));
  await cleanup("session_cancellations", supabase.from("official_session_cancellations").delete().eq("class_id", id));
  await cleanup("class_makeup_sessions", supabase.from("official_class_makeup_sessions").delete().eq("class_id", id));
  await cleanup("makeup_plans_source", supabase.from("official_makeup_plans").delete().eq("source_class_id", id));
  await cleanup("makeup_plans_target", supabase.from("official_makeup_plans").delete().eq("target_class_id", id));
  await cleanup("absence_records_class", supabase.from("official_absence_records").delete().eq("source_class_id", id));
  await cleanup("evaluations_class", supabase.from("official_evaluations").delete().eq("class_id", id));

  if (studentIds.length) {
    await cleanup("tuition_status_students", supabase.from("official_tuition_status").delete().in("student_id", studentIds));
    await cleanup("attendance_rows_students", supabase.from("official_attendance_rows").delete().in("student_id", studentIds));
    await cleanup("absence_records_students", supabase.from("official_absence_records").delete().in("student_id", studentIds));
    await cleanup("makeup_plans_students", supabase.from("official_makeup_plans").delete().in("student_id", studentIds));
    await cleanup("evaluations_students", supabase.from("official_evaluations").delete().in("student_id", studentIds));
  }

  await cleanup("class_schedules", supabase.from("official_class_schedules").delete().eq("class_id", id));
  await cleanup("students", supabase.from("official_students").delete().eq("class_id", id));

  const { error } = await supabase.from("official_classes").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await supabase
    .from("official_v48_state")
    .delete()
    .neq("user_id", "00000000-0000-0000-0000-000000000000");

  if (cleanupErrors.length) {
    return NextResponse.json({
      ok: true,
      warning: "Đã xóa lớp nhưng có một số mục phụ cần kiểm tra",
      ...(canTuition(user) ? { cleanupErrors } : {}),
    });
  }

  return NextResponse.json({ ok: true, deletedClassId: id, deletedStudentIds: studentIds });
}


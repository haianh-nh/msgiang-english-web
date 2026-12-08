import { NextRequest, NextResponse } from "next/server";
import { canManage, requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { STUDY_NOTE_MAX, cleanStudyNote } from "@/lib/study-note";

/** Set a student's "Tình trạng học": the class's own teacher or TA, or Admin / Quản lí / Lễ tân. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser();
  if (response) return response;
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const note = cleanStudyNote(body.studyNote);
  if (note.length > STUDY_NOTE_MAX) return NextResponse.json({ error: `Tình trạng học tối đa ${STUDY_NOTE_MAX} ký tự` }, { status: 400 });

  const sb = supabaseAdmin();
  const { data: student, error: se } = await sb.from("official_students").select("id,class_id").eq("id", id).maybeSingle();
  if (se) return NextResponse.json({ error: se.message }, { status: 500 });
  if (!student) return NextResponse.json({ error: "Không tìm thấy học sinh" }, { status: 404 });

  if (!canManage(user)) {
    const [{ data: klass }, { data: card }] = await Promise.all([
      sb.from("official_classes").select("teacher_id,assistant_teacher_id").eq("id", student.class_id).maybeSingle(),
      sb.from("official_teachers").select("id").eq("user_id", user.id).maybeSingle(),
    ]);
    const mine = !!card?.id && [klass?.teacher_id, klass?.assistant_teacher_id].some((t) => t && String(t) === String(card.id));
    if (!mine) return NextResponse.json({ error: "Chỉ giáo viên, TA của lớp hoặc quản lý được sửa tình trạng học" }, { status: 403 });
  }

  const { error } = await sb.from("official_students").update({ study_note: note || null, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, studyNote: note });
}

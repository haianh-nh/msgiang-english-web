import { NextRequest, NextResponse } from "next/server";
import { requireUser, canManage } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";

const LIMITS = { name: 120, parent_name: 120, parent_phone: 20, contact: 200, note: 500, study_note: 80 } as const;

/** Edit a student's own details (name, parent, phone, other contact, note). */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền sửa thông tin học sinh" }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const update: Record<string, string | null> = {};
  const map: [keyof typeof LIMITS, string][] = [["name", "name"], ["parent_name", "parentName"], ["parent_phone", "parentPhone"], ["contact", "contact"], ["note", "note"], ["study_note", "studyNote"]];
  for (const [col, key] of map) {
    if (body[key] === undefined) continue;
    let v = String(body[key] ?? "").trim();
    if (col === "parent_phone") v = v.replace(/[^\d+]/g, "");
    if (col === "study_note") v = v.replace(/\s+/g, " ");
    if (v.length > LIMITS[col]) return NextResponse.json({ error: "Thông tin quá dài" }, { status: 400 });
    update[col] = v || null;
  }
  if ("name" in update && !update.name) return NextResponse.json({ error: "Tên học sinh không được trống" }, { status: 400 });
  if (!Object.keys(update).length) return NextResponse.json({ error: "Không có thông tin nào để sửa" }, { status: 400 });

  const supabase = supabaseAdmin();
  const { data: student, error: findError } = await supabase.from("official_students").select("id,class_id").eq("id", id).maybeSingle();
  if (findError) return NextResponse.json({ error: findError.message }, { status: 500 });
  if (!student) return NextResponse.json({ error: "Không tìm thấy học sinh" }, { status: 404 });
  const { data: klass, error: classError } = await supabase.from("official_classes").select("status").eq("id", student.class_id).maybeSingle();
  if (classError) return NextResponse.json({ error: classError.message }, { status: 500 });
  if (String(klass?.status || "active").toLowerCase() === "ended") {
    return NextResponse.json({ error: "Lớp đã kết thúc, không thể sửa thông tin học sinh." }, { status: 409 });
  }

  const { data, error } = await supabase
    .from("official_students")
    .update({ ...update, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select("id,name,parent_name,parent_phone,contact,note,study_note")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await supabase.from("official_v48_state").delete().neq("user_id", "00000000-0000-0000-0000-000000000000");
  return NextResponse.json({ ok: true, student: data });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền xóa học sinh" }, { status: 403 });

  const { id } = await params;
  const supabase = supabaseAdmin();

  const { data: student, error: studentError } = await supabase
    .from("official_students")
    .select("id,class_id")
    .eq("id", id)
    .maybeSingle();

  if (studentError) return NextResponse.json({ error: studentError.message }, { status: 500 });
  if (!student) return NextResponse.json({ error: "Không tìm thấy học sinh" }, { status: 404 });

  const { data: klass, error: classError } = await supabase
    .from("official_classes")
    .select("id,status")
    .eq("id", student.class_id)
    .maybeSingle();

  if (classError) return NextResponse.json({ error: classError.message }, { status: 500 });
  if (String(klass?.status || "active").toLowerCase() === "ended") {
    return NextResponse.json({ error: "Lớp đã kết thúc, không thể xóa học sinh." }, { status: 409 });
  }

  // Upcoming makeup placements of a removed student would still take a seat in the
  // receiving lesson and show as a nameless row; cancel them first.
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const { data: plans, error: planError } = await supabase
    .from("official_makeup_plans").select("id,target_session_key").eq("student_id", id).eq("status", "scheduled");
  if (planError) return NextResponse.json({ error: planError.message }, { status: 500 });
  const upcoming = (plans || []).filter((p: any) => String(p.target_session_key || "").split("|")[1] >= today).map((p: any) => p.id);
  if (upcoming.length) {
    const { error: cancelError } = await supabase
      .from("official_makeup_plans").update({ status: "cancelled", cancelled_at: new Date().toISOString() }).in("id", upcoming);
    if (cancelError) return NextResponse.json({ error: cancelError.message }, { status: 500 });
  }

  const { error } = await supabase.from("official_students").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

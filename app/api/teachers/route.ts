import { NextRequest, NextResponse } from "next/server";
import { requireUser, canManage, canAdmin, sanitizeUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { hashPassword } from "@/lib/password";
import { fetchTeachersV48 } from "@/lib/classes";
import { PUBLIC_USER_SELECT, TEACHER_BASE_SELECT } from "@/lib/db-selects";
import { ensureCard } from "@/lib/server/staff-pay";
import { canTouchAccount, nextRoles, rolesFromLegacy, selfEditProblem, tempPassword as makeTempPassword } from "@/lib/server/staff-policy";

function normalizePhone(v: any) {
  const s = String(v || "").trim();
  if (s === "admin") return "admin";
  return s.replace(/\D/g, "");
}

async function fullTeacher(id: string) {
  const { data, error } = await supabaseAdmin()
    .from("official_teachers")
    .select(`${TEACHER_BASE_SELECT}, official_users:user_id(id,phone,email,roles,status,must_change_password)`)
    .eq("id", id)
    .single();

  if (error) throw error;
  const row: any = data as any;
  const user = Array.isArray(row.official_users) ? row.official_users[0] : row.official_users;
  return {
    id: row.id,
    userId: row.user_id || user?.id || "",
    name: row.name,
    phone: row.phone || user?.phone || "",
    email: row.email || user?.email || "",
    roles: Array.isArray(user?.roles) ? user.roles : ["teacher"],
    status: row.status || user?.status || "active",
    mustChangePassword: !!user?.must_change_password,
    note: row.note || "",
  };
}

export async function GET() {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền xem giáo viên" }, { status: 403 });

  try {
    const teachers = await fetchTeachersV48();
    // Every account is staff: list the ones without a card too (e.g. Lễ tân). A card-less Admin
    // account is the system login, not a person on staff, so it stays hidden.
    const { data: users, error } = await supabaseAdmin().from("official_users").select("id,name,phone,email,roles,status,must_change_password");
    if (error) throw error;
    const carded = new Set(teachers.map((t: any) => t.userId).filter(Boolean));
    const cardless = (users || []).filter((u: any) => !carded.has(u.id) && !(Array.isArray(u.roles) && u.roles.includes("admin"))).map((u: any) => ({
      id: "", userId: u.id, name: u.name || u.phone, phone: u.phone || "", email: u.email || "",
      roles: Array.isArray(u.roles) ? u.roles : [], status: u.status === "inactive" ? "inactive" : "active",
      mustChangePassword: !!u.must_change_password, note: "",
    }));
    const all = [...teachers, ...cardless].sort((a: any, b: any) => String(a.name).localeCompare(String(b.name), "vi"));
    return NextResponse.json({ ok: true, teachers: all });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Không tải được giáo viên" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền tạo giáo viên" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const name = String(body.name || "").trim();
  const phone = normalizePhone(body.phone);
  const email = String(body.email || "").trim();
  const roles = nextRoles(user, [], body.roles ?? rolesFromLegacy(body.role) ?? ["teacher"]);
  // The temporary password is always generated here; a chosen one is not accepted.
  const tempPassword = makeTempPassword();

  if (!name || !phone) return NextResponse.json({ error: "Thiếu tên hoặc SĐT/tài khoản" }, { status: 400 });

  const supabase = supabaseAdmin();
  const password_hash = await hashPassword(tempPassword);

  let appUser: any = null;
  const { data: existingUser } = await supabase.from("official_users").select(PUBLIC_USER_SELECT).eq("phone", phone).maybeSingle();

  if (existingUser) {
    // Creating a teacher with an existing account's phone used to reset that account's password and
    // roles (an Admin's included). Existing accounts are edited or reset explicitly instead.
    return NextResponse.json({ error: "Số điện thoại này đã có tài khoản. Hãy sửa nhân sự đó hoặc đặt lại mật khẩu." }, { status: 409 });
  } else {
    const { data, error } = await supabase
      .from("official_users")
      .insert({ name, phone, email, roles, password_hash, status: "active", must_change_password: true })
      .select(PUBLIC_USER_SELECT)
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    appUser = data;
  }

  const { data: existingTeacher } = await supabase.from("official_teachers").select(TEACHER_BASE_SELECT).eq("phone", phone).maybeSingle();

  let teacherId = "";
  if (existingTeacher) {
    const { data, error } = await supabase
      .from("official_teachers")
      .update({ user_id: appUser.id, name, phone, email, status: "active", updated_at: new Date().toISOString() })
      .eq("id", existingTeacher.id)
      .select("id")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    teacherId = data.id;
  } else {
    const { data, error } = await supabase
      .from("official_teachers")
      .insert({ user_id: appUser.id, name, phone, email, status: "active" })
      .select("id")
      .single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    teacherId = data.id;
  }

  const teacher = await fullTeacher(teacherId);
  return NextResponse.json({ ok: true, teacher, user: sanitizeUser(appUser), tempPassword });
}

export async function PATCH(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền sửa giáo viên" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  let id = String(body.id || "");
  if (!id && body.userId) {
    // An account listed without a card: check permission on the account, then give it a card.
    const { data: acc } = await supabaseAdmin().from("official_users").select("roles").eq("id", String(body.userId)).maybeSingle();
    if (!acc) return NextResponse.json({ error: "Không tìm thấy tài khoản" }, { status: 404 });
    if (!canTouchAccount(user, Array.isArray(acc.roles) ? acc.roles : [])) {
      return NextResponse.json({ error: "Chỉ Admin được sửa tài khoản Admin / Quản lí / Lễ tân" }, { status: 403 });
    }
    try { id = await ensureCard(String(body.userId), { allowAdmin: true }); } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }
  }
  if (!id) return NextResponse.json({ error: "Thiếu id nhân viên" }, { status: 400 });

  const supabase = supabaseAdmin();
  const { data: teacher } = await supabase.from("official_teachers").select(TEACHER_BASE_SELECT).eq("id", id).single();
  if (!teacher) return NextResponse.json({ error: "Không tìm thấy giáo viên" }, { status: 404 });

  const name = String(body.name ?? teacher.name ?? "").trim();
  const phone = normalizePhone(body.phone ?? teacher.phone);
  const email = String(body.email ?? teacher.email ?? "").trim();
  const status = String(body.status ?? teacher.status ?? "active") === "inactive" ? "inactive" : "active";

  if (!name || !phone) return NextResponse.json({ error: "Thiếu tên hoặc số điện thoại" }, { status: 400 });

  let currentRoles: string[] = [];
  if (teacher.user_id) {
    const { data: cur } = await supabase.from("official_users").select("roles,phone").eq("id", teacher.user_id).maybeSingle();
    currentRoles = Array.isArray(cur?.roles) ? cur!.roles : [];
  }
  if (!canTouchAccount(user, currentRoles)) {
    return NextResponse.json({ error: "Chỉ Admin được sửa tài khoản Admin / Quản lí / Lễ tân" }, { status: 403 });
  }
  const roles = nextRoles(user, currentRoles, body.roles ?? rolesFromLegacy(body.role));
  const selfProblem = selfEditProblem(user.id, String(teacher.user_id || ""), roles, status, user);
  if (selfProblem) return NextResponse.json({ error: selfProblem }, { status: 400 });
  if (phone !== normalizePhone(teacher.phone)) {
    const { data: clash } = await supabase.from("official_users").select("id").eq("phone", phone).maybeSingle();
    if (clash && clash.id !== teacher.user_id) return NextResponse.json({ error: "Số điện thoại này đã thuộc tài khoản khác" }, { status: 409 });
  }

  let userId = teacher.user_id;
  if (!userId) {
    const { data: existingUser } = await supabase.from("official_users").select(PUBLIC_USER_SELECT).eq("phone", phone).maybeSingle();
    if (existingUser) return NextResponse.json({ error: "Số điện thoại này đã có tài khoản khác" }, { status: 409 });
    else {
      const password_hash = await hashPassword(makeTempPassword());
      const { data: newUser, error: ue } = await supabase
        .from("official_users")
        .insert({ name, phone, email, roles, status, password_hash, must_change_password: true })
        .select(PUBLIC_USER_SELECT)
        .single();
      if (ue) return NextResponse.json({ error: ue.message }, { status: 500 });
      userId = newUser.id;
    }
  }

  const { error: ue } = await supabase
    .from("official_users")
    .update({ name, phone, email, roles, status, updated_at: new Date().toISOString() })
    .eq("id", userId);
  if (ue) return NextResponse.json({ error: ue.message }, { status: 500 });

  const { error: te } = await supabase
    .from("official_teachers")
    .update({ user_id: userId, name, phone, email, status, note: body.note || null, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (te) return NextResponse.json({ error: te.message }, { status: 500 });

  return NextResponse.json({ ok: true, teacher: await fullTeacher(id) });
}

export async function DELETE(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền xóa giáo viên" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const id = String(body.id || "");
  if (!id) return NextResponse.json({ error: "Thiếu id giáo viên" }, { status: 400 });

  const supabase = supabaseAdmin();

  const { data: teacher, error: te } = await supabase
    .from("official_teachers")
    .select(`${TEACHER_BASE_SELECT}, official_users:user_id(id,phone,email,roles,status,must_change_password)`)
    .eq("id", id)
    .single();

  if (te || !teacher) return NextResponse.json({ error: "Không tìm thấy giáo viên" }, { status: 404 });

  const teacherRow: any = teacher as any;
  const appUser = Array.isArray(teacherRow.official_users) ? teacherRow.official_users[0] : teacherRow.official_users;
  const roles = Array.isArray(appUser?.roles) ? appUser.roles : [];

  if (appUser?.id === user.id) {
    return NextResponse.json({ error: "Không thể xóa chính tài khoản đang đăng nhập" }, { status: 400 });
  }

  if (!canTouchAccount(user, roles)) {
    return NextResponse.json({ error: "Chỉ Admin được xóa tài khoản Admin / Quản lí / Lễ tân" }, { status: 403 });
  }

  const { data: endedAssignments, error: endedAssignmentError } = await supabase
    .from("official_classes")
    .select("id,name,status")
    .or(`teacher_id.eq.${id},assistant_teacher_id.eq.${id}`)
    .eq("status", "ended")
    .limit(1);

  if (endedAssignmentError) return NextResponse.json({ error: endedAssignmentError.message }, { status: 500 });
  if ((endedAssignments || []).length) {
    return NextResponse.json({
      error: "Không thể xóa nhân sự đang nằm trong lớp đã kết thúc. Cần giữ nguyên lịch sử lớp.",
    }, { status: 409 });
  }

  // Gỡ giáo viên/TA khỏi các lớp đang học trước để giao diện không còn gán lớp cũ.
  await supabase
    .from("official_classes")
    .update({ teacher_id: null })
    .eq("teacher_id", id)
    .neq("status", "ended");

  await supabase
    .from("official_classes")
    .update({ assistant_teacher_id: null, assistant_name: null })
    .eq("assistant_teacher_id", id)
    .neq("status", "ended");

  const userId = teacherRow.user_id || appUser?.id || null;

  const { error: de } = await supabase.from("official_teachers").delete().eq("id", id);
  if (de) return NextResponse.json({ error: de.message }, { status: 500 });

  if (userId) {
    await supabase.from("official_sessions").delete().eq("user_id", userId);
    const { error: ue } = await supabase.from("official_users").delete().eq("id", userId);
    if (ue) return NextResponse.json({ error: ue.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deletedTeacherId: id, deletedUserId: userId });
}


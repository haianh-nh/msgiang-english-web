import { NextResponse } from "next/server";
import { requireUser, canManage } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { hashPassword } from "@/lib/password";
import { canTouchAccount, tempPassword as makeTempPassword } from "@/lib/server/staff-policy";

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canManage(user)) return NextResponse.json({ error: "Không có quyền reset mật khẩu" }, { status: 403 });

  const { id } = await params;
  const supabase = supabaseAdmin();
  const { data: teacher, error: te } = await supabase.from("official_teachers").select("id,user_id,name,phone").eq("id", id).single();
  if (te || !teacher) return NextResponse.json({ error: "Không tìm thấy giáo viên" }, { status: 404 });

  let userId = teacher.user_id;
  if (!userId) {
    const { data: appUser } = await supabase.from("official_users").select("id").eq("phone", teacher.phone).maybeSingle();
    if (appUser) {
      userId = appUser.id;
      await supabase.from("official_teachers").update({ user_id: userId }).eq("id", id);
    }
  }
  if (!userId) return NextResponse.json({ error: "Giáo viên chưa có tài khoản đăng nhập" }, { status: 400 });
  // Reading another account's new password = taking it over: only an Admin may do it for privileged accounts.
  const { data: target } = await supabase.from("official_users").select("roles").eq("id", userId).maybeSingle();
  if (!canTouchAccount(user, Array.isArray(target?.roles) ? target!.roles : [])) {
    return NextResponse.json({ error: "Chỉ Admin được đặt lại mật khẩu tài khoản Admin / Quản lí / Lễ tân" }, { status: 403 });
  }
  if (userId === user.id) return NextResponse.json({ error: "Dùng mục Đổi mật khẩu cho tài khoản của bạn" }, { status: 400 });

  const tempPassword = makeTempPassword();
  const password_hash = await hashPassword(tempPassword);
  const { error } = await supabase
    .from("official_users")
    .update({ password_hash, must_change_password: true, updated_at: new Date().toISOString() })
    .eq("id", userId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Sign the account out everywhere: the old password must not keep working through an open session.
  await supabase.from("official_sessions").delete().eq("user_id", userId);
  return NextResponse.json({ ok: true, tempPassword, phone: teacher.phone, name: teacher.name });
}

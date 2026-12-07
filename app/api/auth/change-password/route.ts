import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { requireUser, SESSION_COOKIE } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { hashPassword, verifyPassword } from "@/lib/password";

export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;

  const body = await req.json().catch(() => ({}));
  const password = String(body.password || "");
  const current = String(body.currentPassword || "");
  if (password.length < 6) {
    return NextResponse.json({ error: "Mật khẩu mới tối thiểu 6 ký tự" }, { status: 400 });
  }

  const supabase = supabaseAdmin();
  const { data: me, error: meError } = await supabase.from("official_users").select("password_hash,must_change_password").eq("id", user.id).single();
  if (meError || !me) return NextResponse.json({ error: meError?.message || "Không tìm thấy tài khoản" }, { status: 500 });
  // Anyone holding an open session could change the password before. The current password is now
  // required, except right after a reset (must_change_password), where the user just typed the temporary one.
  if (!me.must_change_password) {
    if (!current) return NextResponse.json({ error: "Nhập mật khẩu hiện tại" }, { status: 400 });
    if (!(await verifyPassword(current, me.password_hash))) {
      return NextResponse.json({ error: "Mật khẩu hiện tại không đúng" }, { status: 403 });
    }
  }
  if (await verifyPassword(password, me.password_hash)) {
    return NextResponse.json({ error: "Mật khẩu mới phải khác mật khẩu hiện tại" }, { status: 400 });
  }

  const password_hash = await hashPassword(password);
  const { error } = await supabase
    .from("official_users")
    .update({ password_hash, must_change_password: false, updated_at: new Date().toISOString() })
    .eq("id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Other devices are signed out; this one stays signed in.
  const token = (await cookies()).get(SESSION_COOKIE)?.value || "";
  await supabase.from("official_sessions").delete().eq("user_id", user.id).neq("token", token);
  return NextResponse.json({ ok: true });
}

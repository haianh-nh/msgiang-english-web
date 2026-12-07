import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { isAdmin } from "@/lib/server/payroll-admin";

/** Admin: mark a closed month as transferred. */
export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!isAdmin(user)) return NextResponse.json({ error: "Chỉ Admin" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const sb = supabaseAdmin();
  const { data: p } = await sb.from("official_payrolls").select("status").eq("teacher_id", String(b.teacherId || "")).eq("month", String(b.month || "")).maybeSingle();
  if (!p) return NextResponse.json({ error: "Chốt lương trước khi chuyển tiền." }, { status: 409 });
  if (p.status === "paid") return NextResponse.json({ error: "Đã đánh dấu chuyển rồi." }, { status: 409 });
  const { error } = await sb.from("official_payrolls").update({ status: "paid", paid_by: user.id, paid_at: new Date().toISOString() })
    .eq("teacher_id", String(b.teacherId)).eq("month", String(b.month)).eq("status", "closed");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

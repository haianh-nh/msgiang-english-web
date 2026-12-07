import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { isAdmin, isMonthClosed, validMonth } from "@/lib/server/payroll-admin";

/** Admin: add a bonus (+) or deduction (−) with a note to one person's month. */
export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!isAdmin(user)) return NextResponse.json({ error: "Chỉ Admin" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const amount = Number(b.amount);
  const note = String(b.note || "").trim().slice(0, 300);
  if (!b.teacherId || !validMonth(b.month)) return NextResponse.json({ error: "Thiếu nhân viên hoặc tháng" }, { status: 400 });
  if (!Number.isInteger(amount) || amount === 0) return NextResponse.json({ error: "Số tiền phải khác 0" }, { status: 400 });
  if (!note) return NextResponse.json({ error: "Nhập ghi chú" }, { status: 400 });
  if (await isMonthClosed(String(b.teacherId), b.month)) return NextResponse.json({ error: "Lương tháng này đã chốt" }, { status: 409 });
  const { error } = await supabaseAdmin().from("official_payroll_adjustments").insert({ teacher_id: b.teacherId, month: b.month, amount, note, created_by: user.id });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!isAdmin(user)) return NextResponse.json({ error: "Chỉ Admin" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const sb = supabaseAdmin();
  const { data: a } = await sb.from("official_payroll_adjustments").select("teacher_id,month").eq("id", String(b.id || "")).maybeSingle();
  if (!a) return NextResponse.json({ error: "Không tìm thấy" }, { status: 404 });
  if (await isMonthClosed(String(a.teacher_id), a.month)) return NextResponse.json({ error: "Lương tháng này đã chốt" }, { status: 409 });
  const { error } = await sb.from("official_payroll_adjustments").delete().eq("id", String(b.id));
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

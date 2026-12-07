import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { payrollMonth } from "@/lib/server/payroll";
import { isAdmin, monthOver, validMonth } from "@/lib/server/payroll-admin";

/** Admin: close one person's month — stores the computed pay as a snapshot that never changes again. */
export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!isAdmin(user)) return NextResponse.json({ error: "Chỉ Admin được chốt lương" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const teacherId = String(b.teacherId || "");
  if (!teacherId || !validMonth(b.month)) return NextResponse.json({ error: "Thiếu nhân viên hoặc tháng" }, { status: 400 });
  if (!monthOver(b.month)) return NextResponse.json({ error: "Tháng chưa kết thúc, chưa chốt được." }, { status: 409 });

  const row = (await payrollMonth(b.month)).find((r) => r.teacherId === teacherId);
  if (!row) return NextResponse.json({ error: "Không tìm thấy nhân viên" }, { status: 404 });
  if (row.status !== "open") return NextResponse.json({ error: "Lương tháng này đã chốt" }, { status: 409 });
  if (row.line.missingRate) return NextResponse.json({ error: "Chưa có mức lương, chưa chốt được." }, { status: 409 });
  if (row.line.unattended.length) {
    return NextResponse.json({ error: `Còn ${row.line.unattended.length} buổi chưa điểm danh. Điểm danh bù ở Lịch dạy rồi chốt lại.`, unattended: row.line.unattended }, { status: 409 });
  }
  const { error } = await supabaseAdmin().from("official_payrolls").insert({
    teacher_id: teacherId, month: b.month, status: "closed", total: row.line.total, snapshot: row.line, closed_by: user.id, closed_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: /duplicate/i.test(error.message) ? "Lương tháng này đã chốt" : error.message }, { status: error.code === "23505" ? 409 : 500 });
  return NextResponse.json({ ok: true, total: row.line.total });
}

/** Admin: reopen a closed month that has not been transferred yet. */
export async function DELETE(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!isAdmin(user)) return NextResponse.json({ error: "Chỉ Admin" }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const sb = supabaseAdmin();
  const { data: p } = await sb.from("official_payrolls").select("status").eq("teacher_id", String(b.teacherId || "")).eq("month", String(b.month || "")).maybeSingle();
  if (!p) return NextResponse.json({ error: "Tháng này chưa chốt" }, { status: 404 });
  if (p.status === "paid") return NextResponse.json({ error: "Đã chuyển tiền, không mở lại được." }, { status: 409 });
  const { error } = await sb.from("official_payrolls").delete().eq("teacher_id", String(b.teacherId)).eq("month", String(b.month)).eq("status", "closed");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

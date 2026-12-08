import { STAFF_BUCKET, isMonthClosed } from "@/lib/server/staff-pay";
import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { earliestOpenMonth, ownCardId } from "@/lib/server/reimbursements";

const isAdmin = (u: any) => Array.isArray(u?.roles) && u.roles.includes("admin");
type Ctx = { params: Promise<{ id: string }> };

/** Admin: approve (goes into the earliest payroll not yet closed) or reject with a reason. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!isAdmin(user)) return NextResponse.json({ error: "Chỉ Admin được duyệt hoàn tiền" }, { status: 403 });
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const sb = supabaseAdmin();
  const { data: r, error: re } = await sb.from("official_reimbursements").select("id,teacher_id,status").eq("id", id).maybeSingle();
  if (re) return NextResponse.json({ error: re.message }, { status: 500 });
  if (!r) return NextResponse.json({ error: "Không tìm thấy khoản hoàn tiền" }, { status: 404 });
  if (r.status !== "pending") return NextResponse.json({ error: "Khoản này đã được xử lý" }, { status: 409 });

  const decided = { decided_by: user.id, decided_at: new Date().toISOString() };
  if (body.action === "approve") {
    const month = await earliestOpenMonth(String(r.teacher_id));
    const { error } = await sb.from("official_reimbursements").update({ ...decided, status: "approved", payroll_month: month }).eq("id", id).eq("status", "pending");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, payrollMonth: month });
  }
  if (body.action === "reject") {
    const reason = String(body.reason || "").trim().slice(0, 500);
    if (!reason) return NextResponse.json({ error: "Nhập lý do từ chối" }, { status: 400 });
    const { error } = await sb.from("official_reimbursements").update({ ...decided, status: "rejected", reject_reason: reason }).eq("id", id).eq("status", "pending");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "Thao tác không hợp lệ" }, { status: 400 });
}

/** Staff may withdraw their own request while it is pending. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { user, response } = await requireUser();
  if (response) return response;
  const { id } = await params;
  const teacherId = await ownCardId(user.id);
  const sb = supabaseAdmin();
  const { data: r } = await sb.from("official_reimbursements").select("teacher_id,status,receipt_path,payroll_month").eq("id", id).maybeSingle();
  if (!r || !teacherId || String(r.teacher_id) !== teacherId) return NextResponse.json({ error: "Không tìm thấy yêu cầu ứng tiền của bạn" }, { status: 404 });
  // An approved request can go too, and comes off that month's pay — unless that month is
  // already closed, since its payslip is final.
  if (r.status === "approved" && r.payroll_month && (await isMonthClosed(teacherId, String(r.payroll_month)))) {
    return NextResponse.json({ error: `Lương tháng ${String(r.payroll_month).slice(5)}/${String(r.payroll_month).slice(0, 4)} đã chốt, không xóa được khoản này. Hãy báo Admin.` }, { status: 409 });
  }
  const { error } = await sb.from("official_reimbursements").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (r.receipt_path) {
    try { await sb.storage.from(STAFF_BUCKET).remove([String(r.receipt_path)]); } catch { /* the request is gone; a stray photo is harmless */ }
  }
  return NextResponse.json({ ok: true });
}

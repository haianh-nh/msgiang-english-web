import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { ownCardId, receiptUrl } from "@/lib/server/reimbursements";

const isAdmin = (u: any) => Array.isArray(u?.roles) && u.roles.includes("admin");

async function shape(rows: any[]) {
  return Promise.all(rows.map(async (r: any) => ({
    id: r.id, teacherId: String(r.teacher_id), name: r.official_teachers?.name || "", amount: Number(r.amount), purpose: r.purpose,
    purchaseDate: r.purchase_date, status: r.status, rejectReason: r.reject_reason || "", payrollMonth: r.payroll_month || "",
    createdAt: r.created_at, decidedAt: r.decided_at, receiptUrl: await receiptUrl(r.receipt_path),
  })));
}

/** Admin: pending ones of everyone. Staff: their own, newest first. */
export async function GET() {
  const { user, response } = await requireUser();
  if (response) return response;
  const sb = supabaseAdmin();
  const select = "*, official_teachers(name)";
  if (isAdmin(user)) {
    const { data, error } = await sb.from("official_reimbursements").select(select).eq("status", "pending").order("created_at", { ascending: true });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, items: await shape(data || []) });
  }
  const teacherId = await ownCardId(user.id);
  if (!teacherId) return NextResponse.json({ ok: true, items: [] });
  const { data, error } = await sb.from("official_reimbursements").select(select).eq("teacher_id", teacherId).order("created_at", { ascending: false }).limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, items: await shape(data || []) });
}

/** Staff submit their own: amount, purpose, purchase date, receipt photo. */
export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (isAdmin(user)) return NextResponse.json({ error: "Admin không có lương nên không gửi hoàn tiền." }, { status: 400 });
  const teacherId = await ownCardId(user.id);
  if (!teacherId) return NextResponse.json({ error: "Tài khoản chưa có hồ sơ lương. Hãy báo Admin." }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const amount = Number(body.amount);
  const purpose = String(body.purpose || "").trim().slice(0, 500);
  const date = String(body.purchaseDate || "");
  const receipt = String(body.receiptPath || "");
  if (!Number.isInteger(amount) || amount <= 0 || amount > 100_000_000) return NextResponse.json({ error: "Số tiền không hợp lệ" }, { status: 400 });
  if (!purpose) return NextResponse.json({ error: "Nhập mục đích mua" }, { status: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Chọn ngày mua" }, { status: 400 });
  if (!receipt.startsWith(`receipts/${teacherId}/`)) return NextResponse.json({ error: "Thiếu ảnh hóa đơn" }, { status: 400 });
  const { error } = await supabaseAdmin().from("official_reimbursements").insert({
    teacher_id: teacherId, amount, purpose, purchase_date: date, receipt_path: receipt, created_by: user.id,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

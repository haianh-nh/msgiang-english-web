import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { earliestOpenMonth, ownCardId, receiptUrl } from "@/lib/server/reimbursements";
import { requestMonth } from "@/lib/payroll/request-month";

const isAdmin = (u: any) => Array.isArray(u?.roles) && u.roles.includes("admin");

async function shape(rows: any[], openMonth = "") {
  return Promise.all(rows.map(async (r: any) => ({
    month: requestMonth({ status: r.status, payrollMonth: r.payroll_month, createdAt: r.created_at, decidedAt: r.decided_at }, openMonth),
    id: r.id, teacherId: String(r.teacher_id), name: r.official_teachers?.name || "", amount: Number(r.amount), purpose: r.purpose,
    purchaseDate: r.purchase_date, status: r.status, rejectReason: r.reject_reason || "", payrollMonth: r.payroll_month || "",
    createdAt: r.created_at, decidedAt: r.decided_at, receiptUrl: await receiptUrl(r.receipt_path),
  })));
}

/** Admin: pending ones of everyone (`?status=all`: every request, newest first; with `&month=`,
 * decided ones only of that month; `?view=count`: just the number waiting). Staff: their own,
 * newest first; with `?month=`, only the ones belonging to that payroll month. */
export async function GET(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  const sb = supabaseAdmin();
  const select = "*, official_teachers(name)";
  const params = req?.nextUrl?.searchParams;
  if (params?.get("view") === "count") {
    if (!isAdmin(user)) return NextResponse.json({ ok: true, pending: 0 });
    const { count, error } = await sb.from("official_reimbursements").select("id", { count: "exact", head: true }).eq("status", "pending");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, pending: count || 0 });
  }
  if (isAdmin(user)) {
    const all = params?.get("status") === "all";
    let query = sb.from("official_reimbursements").select(select);
    if (!all) query = query.eq("status", "pending");
    const { data, error } = await query.order("created_at", { ascending: !all }).limit(300);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const month = params?.get("month") || "";
    const items = await shape(data || []);
    return NextResponse.json({ ok: true, items: month ? items.filter((i) => i.status === "pending" || i.month === month) : items });
  }
  const teacherId = await ownCardId(user.id);
  if (!teacherId) return NextResponse.json({ ok: true, items: [] });
  const { data, error } = await sb.from("official_reimbursements").select(select).eq("teacher_id", teacherId).order("created_at", { ascending: false }).limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const month = params?.get("month") || "";
  const { data: closedRows } = await sb.from("official_payrolls").select("month").eq("teacher_id", teacherId);
  const closed = new Set((closedRows || []).map((p: any) => String(p.month)));
  // `locked`: approved into a month already closed, so it can no longer be deleted.
  const items = (await shape(data || [], await earliestOpenMonth(teacherId))).map((i) => ({ ...i, locked: i.status === "approved" && closed.has(i.payrollMonth) }));
  return NextResponse.json({ ok: true, items: month ? items.filter((i) => i.month === month) : items });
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
  // The photo is optional; when given it must be one this person uploaded.
  if (receipt && !receipt.startsWith(`receipts/${teacherId}/`)) return NextResponse.json({ error: "Ảnh hóa đơn không hợp lệ" }, { status: 400 });
  const { error } = await supabaseAdmin().from("official_reimbursements").insert({
    teacher_id: teacherId, amount, purpose, purchase_date: date, receipt_path: receipt || null, created_by: user.id,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

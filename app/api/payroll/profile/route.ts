import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { FIRST_PAYROLL_MONTH, ensureStaffCard, isMonthClosed, mapRate, signedQrUrl, vnMonth } from "@/lib/server/staff-pay";

const isAdmin = (u: any) => Array.isArray(u?.roles) && u.roles.includes("admin");

/** Pay profile of one staff member: Admin for anyone, staff for themselves. */
export async function GET(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  const sb = supabaseAdmin();
  let teacherId = req.nextUrl.searchParams.get("teacherId") || "";
  if (!isAdmin(user)) {
    const { data: own } = await sb.from("official_teachers").select("id").eq("user_id", user.id).maybeSingle();
    if (!own) return NextResponse.json({ ok: true, rates: [], bank: null, qrUrl: "" });
    if (teacherId && teacherId !== own.id) return NextResponse.json({ error: "Chỉ xem được lương của mình" }, { status: 403 });
    teacherId = String(own.id);
  }
  if (!teacherId) return NextResponse.json({ error: "Thiếu nhân viên" }, { status: 400 });
  const [ratesRes, bankRes] = await Promise.all([
    sb.from("official_staff_pay_rates").select("*").eq("teacher_id", teacherId).order("effective_month", { ascending: true }),
    sb.from("official_staff_bank").select("*").eq("teacher_id", teacherId).maybeSingle(),
  ]);
  if (ratesRes.error) return NextResponse.json({ error: ratesRes.error.message }, { status: 500 });
  const b = bankRes.data;
  return NextResponse.json({
    ok: true, teacherId,
    rates: (ratesRes.data || []).map(mapRate),
    bank: b ? { bankName: b.bank_name || "", accountNumber: b.account_number || "", accountName: b.account_name || "", hasQr: !!b.qr_path } : null,
    qrUrl: await signedQrUrl(b?.qr_path || ""),
  });
}

/** Admin only: pay type and rates (from this month or next) and bank details. */
export async function PUT(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!isAdmin(user)) return NextResponse.json({ error: "Chỉ Admin được sửa thông tin lương" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const sb = supabaseAdmin();

  let teacherId = String(body.teacherId || "");
  try {
    if (!teacherId && body.userId) teacherId = await ensureStaffCard(String(body.userId));
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
  if (!teacherId) return NextResponse.json({ error: "Thiếu nhân viên" }, { status: 400 });

  if (body.pay) {
    const payType = body.pay.payType === "fixed" ? "fixed" : "hourly";
    const base = payType === "fixed" ? Number(body.pay.baseSalary) : 0;
    const hourly = Number(body.pay.hourlyRate);
    if (!Number.isInteger(hourly) || hourly < 0) return NextResponse.json({ error: "Tiền/giờ phải là số nguyên không âm" }, { status: 400 });
    if (payType === "fixed" && (!Number.isInteger(base) || base <= 0)) return NextResponse.json({ error: "Nhập lương cứng" }, { status: 400 });
    // 1-1 and tutoring rates are optional: empty = same as the regular-class rate.
    const optional = (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v));
    const oneOnOne = optional(body.pay.oneOnOneRate), tutoring = optional(body.pay.tutoringRate);
    for (const v of [oneOnOne, tutoring]) if (v !== null && (!Number.isInteger(v) || v < 0)) return NextResponse.json({ error: "Tiền/giờ phải là số nguyên không âm" }, { status: 400 });
    // The first rate a person gets covers everything from the first payroll month; later ones
    // apply from last month (while still open), this month or next month.
    const { data: existing, error: exErr } = await sb.from("official_staff_pay_rates").select("effective_month").eq("teacher_id", teacherId).limit(1);
    if (exErr) return NextResponse.json({ error: exErr.message }, { status: 500 });
    const picked = body.pay.from === "next" ? vnMonth(1) : body.pay.from === "prev" ? vnMonth(-1) : vnMonth(0);
    const month = !(existing || []).length ? FIRST_PAYROLL_MONTH : picked < FIRST_PAYROLL_MONTH ? FIRST_PAYROLL_MONTH : picked;
    if (await isMonthClosed(teacherId, month)) {
      return NextResponse.json({ error: `Lương tháng ${month.slice(5)}/${month.slice(0, 4)} của người này đã chốt. Chọn tháng khác.` }, { status: 409 });
    }
    const { error } = await sb.from("official_staff_pay_rates").upsert(
      { teacher_id: teacherId, pay_type: payType, base_salary: base, hourly_rate: hourly, one_on_one_rate: oneOnOne, tutoring_rate: tutoring, effective_month: month, created_by: user.id, created_at: new Date().toISOString() },
      { onConflict: "teacher_id,effective_month" },
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (body.bank) {
    const qrPath = String(body.bank.qrPath ?? "");
    if (qrPath && !qrPath.startsWith(`qr/${teacherId}/`)) return NextResponse.json({ error: "Ảnh QR không hợp lệ" }, { status: 400 });
    const row: any = {
      teacher_id: teacherId,
      bank_name: String(body.bank.bankName || "").trim().slice(0, 120) || null,
      account_number: String(body.bank.accountNumber || "").replace(/\s+/g, "").slice(0, 40) || null,
      account_name: String(body.bank.accountName || "").trim().toUpperCase().slice(0, 120) || null,
      updated_by: user.id, updated_at: new Date().toISOString(),
    };
    if (body.bank.qrPath !== undefined) row.qr_path = qrPath || null;
    const { error } = await sb.from("official_staff_bank").upsert(row, { onConflict: "teacher_id" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, teacherId });
}

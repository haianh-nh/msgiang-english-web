import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { mapRate, payrollStaff, rateFor, vnMonth } from "@/lib/server/staff-pay";

/** Admin: everyone who is paid, with current rate and whether bank details are complete. */
export async function GET() {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!(Array.isArray(user.roles) && user.roles.includes("admin"))) return NextResponse.json({ error: "Chỉ Admin" }, { status: 403 });
  const sb = supabaseAdmin();
  const [staff, ratesRes, bankRes] = await Promise.all([
    payrollStaff(),
    sb.from("official_staff_pay_rates").select("*"),
    sb.from("official_staff_bank").select("teacher_id,bank_name,account_number,qr_path"),
  ]);
  if (ratesRes.error) return NextResponse.json({ error: ratesRes.error.message }, { status: 500 });
  const rates = (ratesRes.data || []).map(mapRate);
  const banks = new Map((bankRes.data || []).map((b: any) => [String(b.teacher_id), b]));
  const month = vnMonth(0);
  return NextResponse.json({
    ok: true,
    staff: staff.map((s) => {
      const b: any = s.teacherId ? banks.get(s.teacherId) : null;
      return { ...s, rate: s.teacherId ? rateFor(rates, s.teacherId, month) || rates.filter((r) => r.teacherId === s.teacherId).at(-1) || null : null, bankReady: !!(b?.bank_name && b?.account_number), hasQr: !!b?.qr_path };
    }),
  });
}

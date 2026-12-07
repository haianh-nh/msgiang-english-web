import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { payrollMonth } from "@/lib/server/payroll";
import { FIRST_PAYROLL_MONTH, payrollStaff, vnMonth } from "@/lib/server/staff-pay";

const isAdmin = (u: any) => Array.isArray(u?.roles) && u.roles.includes("admin");

/** Lương tháng: Admin gets every staff row; everyone else only their own. */
export async function GET(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  const asked = req.nextUrl.searchParams.get("month") || vnMonth(0);
  if (!/^\d{4}-\d{2}$/.test(asked)) return NextResponse.json({ error: "Tháng không hợp lệ" }, { status: 400 });
  const month = asked < FIRST_PAYROLL_MONTH ? FIRST_PAYROLL_MONTH : asked;

  try {
    if (isAdmin(user)) {
      const [rows, pending, staff] = await Promise.all([
        payrollMonth(month),
        supabaseAdmin().from("official_reimbursements").select("id", { count: "exact", head: true }).eq("status", "pending"),
        payrollStaff(),
      ]);
      // Accounts without a staff card (Lễ tân) are listed so Admin can enter their pay.
      const noCard = staff.filter((x) => !x.teacherId).map((x) => ({ userId: x.userId, name: x.name }));
      return NextResponse.json({ ok: true, month, rows, noCard, pendingReimbursements: pending.count || 0 });
    }
    const { data: own } = await supabaseAdmin().from("official_teachers").select("id").eq("user_id", user.id).maybeSingle();
    if (!own) return NextResponse.json({ ok: true, month, rows: [] });
    const rows = (await payrollMonth(month)).filter((r) => r.teacherId === String(own.id));
    return NextResponse.json({ ok: true, month, rows });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Không tính được lương" }, { status: 500 });
  }
}

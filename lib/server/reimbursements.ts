import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { FIRST_PAYROLL_MONTH, STAFF_BUCKET } from "@/lib/server/staff-pay";

const nextMonth = (m: string) => { const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 7); };

/** Earliest payroll month (from 11/2026) not yet closed for this person: where an approved reimbursement goes. */
export async function earliestOpenMonth(teacherId: string): Promise<string> {
  const { data, error } = await supabaseAdmin().from("official_payrolls").select("month").eq("teacher_id", teacherId);
  if (error) throw error;
  const closed = new Set((data || []).map((r: any) => String(r.month)));
  let m = FIRST_PAYROLL_MONTH;
  while (closed.has(m)) m = nextMonth(m);
  return m;
}

export async function ownCardId(userId: string): Promise<string | null> {
  const { data } = await supabaseAdmin().from("official_teachers").select("id").eq("user_id", userId).maybeSingle();
  return data?.id ? String(data.id) : null;
}

export async function receiptUrl(path: string | null) {
  if (!path) return "";
  const { data } = await supabaseAdmin().storage.from(STAFF_BUCKET).createSignedUrl(path, 300);
  return data?.signedUrl || "";
}

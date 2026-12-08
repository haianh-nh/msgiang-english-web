import "server-only";
import { supabaseAdmin } from "@/lib/supabase";

export const STAFF_BUCKET = "official-staff-files";
export const FIRST_PAYROLL_MONTH = "2026-11";

export const vnMonth = (offset = 0) => {
  const d = new Date(Date.now() + 7 * 3600_000);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + offset);
  return d.toISOString().slice(0, 7);
};

import type { Rate } from "@/lib/payroll/compute";
export type { Rate };
export type Bank = { bankName: string; accountNumber: string; accountName: string; qrPath: string };

export const mapRate = (r: any): Rate => ({
  teacherId: String(r.teacher_id), payType: r.pay_type === "fixed" ? "fixed" : "hourly",
  baseSalary: Number(r.base_salary || 0), hourlyRate: Number(r.hourly_rate || 0),
  oneOnOneRate: r.one_on_one_rate == null ? null : Number(r.one_on_one_rate),
  tutoringRate: r.tutoring_rate == null ? null : Number(r.tutoring_rate),
  effectiveMonth: String(r.effective_month),
});

/** The rate in force for `month`: the latest effective_month not after it. */
export function rateFor(rates: Rate[], teacherId: string, month: string): Rate | null {
  let pick: Rate | null = null;
  for (const r of rates) if (r.teacherId === teacherId && r.effectiveMonth <= month && (!pick || r.effectiveMonth > pick.effectiveMonth)) pick = r;
  return pick;
}

/** Everyone who is paid: every non-admin account, with its staff card (null when it has none yet). */
export async function payrollStaff() {
  const sb = supabaseAdmin();
  const [usersRes, cardsRes] = await Promise.all([
    sb.from("official_users").select("id,name,phone,roles,status"),
    sb.from("official_teachers").select("id,user_id,name,phone,status"),
  ]);
  if (usersRes.error) throw usersRes.error;
  if (cardsRes.error) throw cardsRes.error;
  const cards = cardsRes.data || [];
  return (usersRes.data || [])
    .filter((u: any) => !(Array.isArray(u.roles) && u.roles.includes("admin")))
    .map((u: any) => {
      const card = cards.find((c: any) => c.user_id === u.id) || null;
      return { userId: String(u.id), teacherId: card ? String(card.id) : null, name: card?.name || u.name, phone: u.phone, roles: u.roles || [], status: card?.status || u.status || "active" };
    });
}

/** Staff card of a user, created when missing (Lễ tân accounts have none yet). */
/** Staff card for a payroll account (Admin accounts have no pay). */
export const ensureStaffCard = (userId: string) => ensureCard(userId, { allowAdmin: false });

/** The official_teachers card of an account, created from the account when it has none. */
export async function ensureCard(userId: string, { allowAdmin }: { allowAdmin: boolean }): Promise<string> {
  const sb = supabaseAdmin();
  const { data: card } = await sb.from("official_teachers").select("id").eq("user_id", userId).maybeSingle();
  if (card?.id) return String(card.id);
  const { data: user, error: ue } = await sb.from("official_users").select("id,name,phone,email,roles,status").eq("id", userId).maybeSingle();
  if (ue || !user) throw new Error("Không tìm thấy tài khoản");
  if (!allowAdmin && Array.isArray(user.roles) && user.roles.includes("admin")) throw new Error("Admin không có lương");
  const { data: created, error } = await sb.from("official_teachers")
    .insert({ user_id: user.id, name: user.name, phone: user.phone, email: user.email || null, status: user.status === "inactive" ? "inactive" : "active" })
    .select("id").single();
  if (error) throw error;
  return String(created.id);
}

export async function isMonthClosed(teacherId: string, month: string) {
  const { data } = await supabaseAdmin().from("official_payrolls").select("month").eq("teacher_id", teacherId).eq("month", month).maybeSingle();
  return !!data;
}

export async function signedQrUrl(path: string) {
  if (!path) return "";
  const { data } = await supabaseAdmin().storage.from(STAFF_BUCKET).createSignedUrl(path, 300);
  return data?.signedUrl || "";
}

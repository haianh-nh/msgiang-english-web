// Failed sign-ins per account, kept in official_audit_logs. Temporary passwords are 6 digits:
// without a limit they could be guessed through the login form.
import { supabaseAdmin } from "@/lib/supabase";

export const MAX_FAILURES = 5;
export const WINDOW_MINUTES = 15;
const ACTION = "login_failed";

export async function recentFailures(phone: string, now = Date.now()) {
  const since = new Date(now - WINDOW_MINUTES * 60_000).toISOString();
  const { count } = await supabaseAdmin()
    .from("official_audit_logs")
    .select("id", { count: "exact", head: true })
    .eq("action", ACTION).eq("entity_type", "phone").eq("entity_id", phone)
    .gte("created_at", since);
  return count || 0;
}

export async function recordFailure(phone: string) {
  await supabaseAdmin().from("official_audit_logs").insert({ action: ACTION, entity_type: "phone", entity_id: phone, payload: {} });
}

export async function clearFailures(phone: string) {
  await supabaseAdmin().from("official_audit_logs").delete().eq("action", ACTION).eq("entity_type", "phone").eq("entity_id", phone);
}

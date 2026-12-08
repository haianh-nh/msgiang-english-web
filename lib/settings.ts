import { supabaseAdmin } from "./supabase";

export type OfficialSettings = {
  tuition_per_session: number;
  session_capacity: number;
  center_name: string;
  /** Payroll: deducted when a lesson's attendance is first saved after 00:00 of the lesson day. */
  late_attendance_penalty: number;
  /** Payroll: lessons before this date are never penalised (YYYY-MM-DD). */
  late_penalty_from: string;
  /** Account that receives tuition: VietQR bank BIN, account number, holder (upper-case, no accents). */
  tuition_bank_bin: string;
  tuition_bank_account: string;
  tuition_bank_holder: string;
};

const SETTINGS_TTL_MS = 60_000;
let settingsCache: { value: OfficialSettings; expiresAt: number } | null = null;
let settingsPromise: Promise<OfficialSettings> | null = null;

function defaultSettings(): OfficialSettings {
  return {
    tuition_per_session: 70000,
    session_capacity: 15,
    center_name: "Ms.Giang English Center",
    late_attendance_penalty: 0,
    late_penalty_from: "2026-12-08",
    tuition_bank_bin: "970407",
    tuition_bank_account: "4246388338",
    tuition_bank_holder: "CAO HUONG GIANG",
  };
}

export function clearSettingsCache() {
  settingsCache = null;
  settingsPromise = null;
}

export async function getSettings(options: { force?: boolean } = {}): Promise<OfficialSettings> {
  const now = Date.now();
  if (!options.force && settingsCache && settingsCache.expiresAt > now) return settingsCache.value;
  if (!options.force && settingsPromise) return settingsPromise;

  settingsPromise = (async () => {
    const { data, error } = await supabaseAdmin().from("official_settings").select("key,value");
    if (error) throw error;
    const map = new Map((data || []).map((r: any) => [r.key, r.value]));
    const fallback = defaultSettings();
    const value: OfficialSettings = {
      tuition_per_session: Number(map.get("tuition_per_session") || fallback.tuition_per_session),
      session_capacity: Number(map.get("session_capacity") || fallback.session_capacity),
      center_name: String(map.get("center_name") || fallback.center_name),
      late_attendance_penalty: Math.max(0, Number(map.get("late_attendance_penalty") || 0)),
      late_penalty_from: /^\d{4}-\d{2}-\d{2}$/.test(String(map.get("late_penalty_from") || "")) ? String(map.get("late_penalty_from")) : fallback.late_penalty_from,
      tuition_bank_bin: String(map.get("tuition_bank_bin") || fallback.tuition_bank_bin),
      tuition_bank_account: String(map.get("tuition_bank_account") || fallback.tuition_bank_account),
      tuition_bank_holder: String(map.get("tuition_bank_holder") || fallback.tuition_bank_holder),
    };
    settingsCache = { value, expiresAt: Date.now() + SETTINGS_TTL_MS };
    return value;
  })();

  try {
    return await settingsPromise;
  } finally {
    settingsPromise = null;
  }
}

export async function setSetting(key: string, value: string, updatedBy?: string) {
  const allowed = new Set(["tuition_per_session", "session_capacity", "center_name", "late_attendance_penalty", "late_penalty_from", "tuition_bank_bin", "tuition_bank_account", "tuition_bank_holder"]);
  if (!allowed.has(key)) throw new Error("Invalid setting key");
  const { error } = await supabaseAdmin()
    .from("official_settings")
    .upsert({ key, value: String(value), updated_by: updatedBy || null, updated_at: new Date().toISOString() });
  if (error) throw error;
  clearSettingsCache();
}

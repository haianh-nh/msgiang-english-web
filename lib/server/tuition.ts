import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { getSettings } from "@/lib/settings";
import { rowsOn } from "@/lib/schedule-versions";

// Monthly tuition, shared by GET /api/tuition/state and the write routes so the
// invoice snapshot stored on "Đã gửi"/"Đã nộp" is computed here, not sent by the browser.

export function currentMonthKey() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}`;
}

export function normalizeMonth(v: string | null) {
  const m = String(v || "").match(/^\d{4}-\d{2}$/);
  return m ? m[0] : currentMonthKey();
}

function monthStart(monthKey: string) {
  return `${monthKey}-01`;
}

function addMonthsToMonth(monthKey: string, offset: number) {
  const [y, m] = String(monthKey).split("-").map(Number);
  const d = new Date(Date.UTC(y, (m || 1) - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function nextMonthStart(monthKey: string) {
  return `${addMonthsToMonth(monthKey, 1)}-01`;
}

function addDays(dateText: string, days: number) {
  const d = new Date(`${dateText}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function dayOfWeek(dateText: string) {
  return new Date(`${dateText}T00:00:00Z`).getUTCDay();
}

function validDateText(v: any) {
  const s = String(v || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

function materialAmount(row: any) {
  const n = Number(row?.material_fee || 0);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

/** Amount still owed for an unpaid month: that month's own charges, without the debt it carried. */
export function snapshotAmount(row: any) {
  const snap = row?.snapshot || {};
  // currentAmount excludes the previous debt; "amount" includes it, so summing "amount"
  // over several unpaid months counted the oldest month again in every later month.
  if (snap.currentAmount !== undefined && snap.currentAmount !== null && Number.isFinite(Number(snap.currentAmount))) {
    return Math.max(0, Math.round(Number(snap.currentAmount)));
  }
  const candidates = [snap.amount, snap.total, snap.totalDue];
  for (const v of candidates) {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) return Math.round(n);
  }
  const material = materialAmount(row);
  return material > 0 ? material : 0;
}

function emptyRollup(): any {
  return {
    present: 0,
    late: 0,
    makeup: 0,
    absent: 0,
    excused: 0,
    billable: 0,
    plannedSessions: 0,
    unitPrice: 0,
    tuitionAmount: 0,
    materialFee: 0,
    materialNote: "",
    materialUpdatedAt: null,
    materialUpdatedBy: null,
    adjustmentAmount: 0,
    adjustmentItems: [],
    creditAmount: 0,
    creditItems: [],
    currentAmount: 0,
    previousDebt: 0,
    amount: 0,
    arrearsMonths: [],
    billingEligible: true,
    regularStartMonth: "",
  };
}

function countPlannedSessionsForClass(klass: any, monthKey: string) {
  const start = monthStart(monthKey);
  const end = nextMonthStart(monthKey);
  const classStart = validDateText(klass?.start_date) || start;
  const classEnd = validDateText(klass?.end_date) || "";
  const allRows = Array.isArray(klass?.official_class_schedules) ? klass.official_class_schedules : [];
  if (!allRows.length) return 0;

  // Each day follows the schedule version in force that day, so a schedule change only
  // re-prices the days after it takes effect.
  let count = 0;
  for (let d = start; d < end; d = addDays(d, 1)) {
    if (d < classStart) continue;
    if (classEnd && d > classEnd) continue;
    count += rowsOn(allRows, d).filter((s: any) => Number(s.day_of_week) === dayOfWeek(d)).length;
  }
  return count;
}

function isClassInMonth(c: any, monthKey: string) {
  const start = monthStart(monthKey);
  const end = nextMonthStart(monthKey);
  const classStart = validDateText(c?.start_date) || "1900-01-01";
  const classEnd = validDateText(c?.end_date) || "";
  const status = String(c?.status || "active").toLowerCase();
  if (status === "ended" && classEnd && classEnd < start) return false;
  if (classStart >= end) return false;
  return true;
}

function finalizeRollup(r: any) {
  r.plannedSessions = Number(r.plannedSessions || 0);
  r.unitPrice = Number(r.unitPrice || 0);
  r.billable = r.plannedSessions;
  r.tuitionAmount = Math.max(0, r.plannedSessions * r.unitPrice);
  r.materialFee = Number(r.materialFee || 0);
  r.adjustmentAmount = Math.max(0, Number(r.adjustmentAmount || 0));
  r.creditAmount = Math.max(0, Number(r.creditAmount || 0));
  r.currentAmount = Math.max(0, r.tuitionAmount + r.materialFee + r.adjustmentAmount - r.creditAmount);
  r.previousDebt = Math.max(0, Number(r.previousDebt || 0));
  r.amount = Math.max(0, r.currentAmount + r.previousDebt);
  return r;
}


export type TuitionMonth = {
  monthKey: string;
  unitPrice: number;
  rollups: Record<string, any>;
  payments: Record<string, any>;
  tuitionMessages: Record<string, any>;
  /** Stored invoice of this month per student (null when none was issued). */
  snapshots: Record<string, any>;
  timings: { queries: number; arrears: number };
};

type MonthBase = Omit<TuitionMonth, "timings"> & { paidCount: number; queryDuration: number };
/** Per-request memo so a page that needs several months computes each month once. */
export type MonthCache = Map<string, Promise<MonthBase>>;

const vnDate = (iso: any) => (iso ? new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10) : "");
const monthEnd = (monthKey: string) => addDays(nextMonthStart(monthKey), -1);

/** One month's own charges per student, without any old debt. */
async function computeBase(monthKey: string): Promise<MonthBase> {
  const supabase = supabaseAdmin();
  const settings = await getSettings();
  const unitPrice = Number(settings.tuition_per_session || 70000);

  const queryStarted = performance.now();
  const [classResult, statusResult, creditResult, adjustmentResult] = await Promise.all([
    supabase
      .from("official_classes")
      .select("id,name,status,start_date,end_date, official_students(id,status,tuition_regular_start_month,enrollment_start_date,created_at), official_class_schedules(id,day_of_week,start_time,end_time,sort_order,effective_from)")
      .order("name", { ascending: true }),
    supabase
      .from("official_tuition_status")
      .select("student_id, month_key, paid, paid_at, paid_by, message_sent, message_sent_at, message_sent_by, material_fee, material_note, material_updated_at, material_updated_by, snapshot")
      .eq("month_key", monthKey),
    supabase
      .from("official_tuition_credits")
      .select("id, student_id, class_id, source_session_key, source_month, target_month, amount, reason, status, created_at")
      .eq("target_month", monthKey)
      .eq("status", "active"),
    supabase
      .from("official_tuition_adjustments")
      .select("id,student_id,class_id,adjustment_type,source_month,target_month,enrollment_start_date,first_session_key,session_dates,session_count,unit_price,amount,note,status,created_at,updated_at")
      .eq("target_month", monthKey)
      .in("status", ["pending", "included"]),
  ]);
  const queryDuration = performance.now() - queryStarted;

  if (classResult.error) throw classResult.error;
  if (statusResult.error) throw statusResult.error;
  if (creditResult.error) throw creditResult.error;
  if (adjustmentResult.error) {
    const missingText = `${adjustmentResult.error.code || ""} ${adjustmentResult.error.message || ""}`.toLowerCase();
    const missing = missingText.includes("pgrst205") || missingText.includes("does not exist") || missingText.includes("could not find the table") || missingText.includes("schema cache");
    if (!missing) throw adjustmentResult.error;
  }

  const classes = classResult.data || [];
  const monthClasses = classes.filter((c: any) => isClassInMonth(c, monthKey));
  const statuses = statusResult.data || [];
  const credits = creditResult.data || [];
  const adjustments = adjustmentResult.error ? [] : adjustmentResult.data || [];

  const payments: Record<string, any> = {};
  const tuitionMessages: Record<string, any> = {};
  const currentStatusByStudent = new Map<string, any>();
  let paidCount = 0;
  for (const st of statuses) {
    const sid = String(st.student_id);
    const key = `${monthKey}_${sid}`;
    currentStatusByStudent.set(sid, st);
    if (st.paid) { payments[key] = { paid: true, at: st.paid_at, by: st.paid_by }; paidCount++; }
    if (st.message_sent) tuitionMessages[key] = { sent: true, at: st.message_sent_at, by: st.message_sent_by };
  }

  const creditByStudent: Record<string, { total: number; items: any[] }> = {};
  for (const c of credits) {
    const sid = String(c.student_id);
    const amount = Math.max(0, Math.round(Number(c.amount || 0)));
    creditByStudent[sid] ||= { total: 0, items: [] };
    creditByStudent[sid].total += amount;
    creditByStudent[sid].items.push({
      id: c.id, amount, classId: c.class_id, sourceSessionKey: c.source_session_key, sourceMonth: c.source_month,
      targetMonth: c.target_month, reason: c.reason || "", createdAt: c.created_at,
    });
  }

  const adjustmentByStudent: Record<string, { total: number; items: any[] }> = {};
  for (const item of adjustments) {
    const sid = String(item.student_id);
    const amount = Math.max(0, Math.round(Number(item.amount || 0)));
    adjustmentByStudent[sid] ||= { total: 0, items: [] };
    adjustmentByStudent[sid].total += amount;
    adjustmentByStudent[sid].items.push({
      id: item.id, type: item.adjustment_type, sourceMonth: item.source_month, targetMonth: item.target_month,
      enrollmentStartDate: item.enrollment_start_date, firstSessionKey: item.first_session_key, sessionDates: item.session_dates || [],
      sessionCount: Number(item.session_count || 0), unitPrice: Number(item.unit_price || 0), amount, note: item.note || "",
      status: item.status, createdAt: item.created_at, updatedAt: item.updated_at,
    });
  }

  const lastDay = monthEnd(monthKey);
  const rollups: Record<string, any> = {};
  for (const klass of monthClasses) {
    const classPlannedSessions = countPlannedSessionsForClass(klass, monthKey);
    const students = (klass.official_students || []).filter((x: any) => String(x.status || "active") !== "inactive");

    for (const st of students) {
      const sid = String(st.id);
      // A student who joined after this month is not part of it (matters when an older month is recomputed).
      const joined = validDateText(st.enrollment_start_date) || vnDate(st.created_at);
      if (joined && joined > lastDay) continue;
      const status = currentStatusByStudent.get(sid);
      const regularStartMonth = String(st.tuition_regular_start_month || "");
      const billingEligible = !regularStartMonth || monthKey >= regularStartMonth;
      const r = emptyRollup();
      r.billingEligible = billingEligible;
      r.regularStartMonth = regularStartMonth;
      r.plannedSessions = billingEligible ? classPlannedSessions : 0;
      r.unitPrice = unitPrice;
      r.materialFee = materialAmount(status);
      r.materialNote = String(status?.material_note || "");
      r.materialUpdatedAt = status?.material_updated_at || null;
      r.materialUpdatedBy = status?.material_updated_by || null;
      r.adjustmentAmount = adjustmentByStudent[sid]?.total || 0;
      r.adjustmentItems = adjustmentByStudent[sid]?.items || [];
      r.creditAmount = creditByStudent[sid]?.total || 0;
      r.creditItems = creditByStudent[sid]?.items || [];
      r.classId = String(klass.id);
      rollups[sid] = finalizeRollup(r);
    }
  }

  for (const [sid, status] of currentStatusByStudent.entries()) {
    if (rollups[sid]) continue;
    const r = emptyRollup();
    r.unitPrice = unitPrice;
    r.materialFee = materialAmount(status);
    r.materialNote = String(status?.material_note || "");
    r.adjustmentAmount = adjustmentByStudent[sid]?.total || 0;
    r.adjustmentItems = adjustmentByStudent[sid]?.items || [];
    r.creditAmount = creditByStudent[sid]?.total || 0;
    r.creditItems = creditByStudent[sid]?.items || [];
    rollups[sid] = finalizeRollup(r);
  }

  const snapshots: Record<string, any> = {};
  for (const st of statuses) snapshots[String(st.student_id)] = st.snapshot || null;
  return { monthKey, unitPrice, rollups, payments, tuitionMessages, snapshots, paidCount, queryDuration };
}

function getBase(monthKey: string, cache: MonthCache) {
  if (!cache.has(monthKey)) cache.set(monthKey, computeBase(monthKey));
  return cache.get(monthKey)!;
}

/** Months before `monthKey` in which at least one student was marked paid. */
async function trackedMonthsBefore(monthKey: string): Promise<string[]> {
  const supabase = supabaseAdmin();
  const months = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("official_tuition_status").select("month_key").eq("paid", true).lt("month_key", monthKey)
      .order("month_key", { ascending: true }).range(from, from + 999);
    if (error) throw error;
    for (const r of data || []) months.add(String(r.month_key));
    if (!data || data.length < 1000) break;
  }
  return [...months].sort();
}

/** What a student still owes for an older month: the stored invoice when there is one, else the month's own charge. */
function owedFor(base: MonthBase, sid: string) {
  if (base.payments[`${base.monthKey}_${sid}`]?.paid) return 0;
  const snap = base.snapshots[sid];
  if (snap && Number.isFinite(Number(snap.currentAmount))) return Math.max(0, Math.round(Number(snap.currentAmount)));
  return Math.max(0, Math.round(Number(base.rollups[sid]?.currentAmount || 0)));
}

/**
 * A month with its old debt.
 * Rule (decided by the school, 06/12/2026): an older month counts only if at least one student was
 * marked "Đã nộp" in it. Then every student who has not paid that month owes its own charge, whether
 * or not the invoice was sent. A month nobody marked paid is not carried.
 */
export async function computeTuitionMonth(monthKey: string, cache: MonthCache = new Map()): Promise<TuitionMonth> {
  const base = await getBase(monthKey, cache);
  const arrearsStarted = performance.now();
  const tracked = await trackedMonthsBefore(monthKey);
  const older = await Promise.all(tracked.map((m) => getBase(m, cache)));

  const rollups: Record<string, any> = {};
  for (const [sid, r0] of Object.entries(base.rollups)) {
    const months: any[] = [];
    for (const ob of older) {
      const amount = owedFor(ob, sid);
      if (amount <= 0) continue;
      const src = ob.snapshots[sid] || ob.rollups[sid] || {};
      months.push({
        monthKey: ob.monthKey, amount,
        tuitionAmount: Number(src.tuitionAmount || 0), adjustmentAmount: Number(src.adjustmentAmount || 0),
        materialFee: Number(ob.rollups[sid]?.materialFee || src.materialFee || 0), creditAmount: Number(src.creditAmount || 0),
        plannedSessions: Number(src.plannedSessions || 0), materialNote: ob.rollups[sid]?.materialNote || "",
      });
    }
    const r = { ...r0, arrearsMonths: months, previousDebt: months.reduce((n, x) => n + x.amount, 0) };
    rollups[sid] = finalizeRollup(r);
  }
  const arrears = performance.now() - arrearsStarted;
  return {
    monthKey, unitPrice: base.unitPrice, rollups, payments: base.payments, tuitionMessages: base.tuitionMessages, snapshots: base.snapshots,
    timings: { queries: base.queryDuration, arrears },
  };
}

/** The snapshot stored with an invoice: this month's numbers for one student. */
export function invoiceSnapshot(r: any) {
  if (!r) return null;
  const keys = ["amount", "currentAmount", "tuitionAmount", "adjustmentAmount", "materialFee", "creditAmount", "plannedSessions", "unitPrice", "previousDebt"];
  const out: Record<string, number> = {};
  for (const k of keys) out[k] = Math.round(Number(r[k] || 0));
  return out;
}

export type YearMonthRow = {
  monthKey: string; students: number; charges: number; tuition: number; adjustments: number; materials: number; credits: number;
  collected: number; outstanding: number; paidStudents: number; sentStudents: number;
  /** At least one student marked paid: only then do this month's unpaid amounts become debt. */
  tracked: boolean;
};

/**
 * One line of the yearly summary. Each student counts with that month's own charge
 * (no carried debt, so a debt is never counted in two months). For a paid month with a
 * stored invoice, the invoice amount is used: that is what was actually collected.
 */
export function summarizeMonth(m: Pick<TuitionMonth, "monthKey" | "rollups" | "payments" | "tuitionMessages" | "snapshots">): YearMonthRow {
  const row: YearMonthRow = { monthKey: m.monthKey, students: 0, charges: 0, tuition: 0, adjustments: 0, materials: 0, credits: 0, collected: 0, outstanding: 0, paidStudents: 0, sentStudents: 0, tracked: false };
  for (const [sid, r] of Object.entries(m.rollups)) {
    const key = `${m.monthKey}_${sid}`;
    const paid = !!m.payments[key]?.paid;
    const snap = m.snapshots?.[sid];
    const fromSnap = paid && snap && Number.isFinite(Number(snap.currentAmount));
    const own = Math.max(0, Math.round(fromSnap ? Number(snap.currentAmount) : Number(r.currentAmount || 0)));
    if (own <= 0 && !paid) continue;
    row.students++;
    row.charges += own;
    row.tuition += fromSnap ? Number(snap.tuitionAmount || 0) : Number(r.tuitionAmount || 0);
    row.adjustments += fromSnap ? Number(snap.adjustmentAmount || 0) : Number(r.adjustmentAmount || 0);
    row.materials += fromSnap ? Number(snap.materialFee || 0) : Number(r.materialFee || 0);
    row.credits += fromSnap ? Number(snap.creditAmount || 0) : Number(r.creditAmount || 0);
    if (paid) { row.collected += own; row.paidStudents++; }
    if (m.tuitionMessages[key]?.sent) row.sentStudents++;
  }
  row.outstanding = row.charges - row.collected;
  row.tracked = row.paidStudents > 0;
  return row;
}

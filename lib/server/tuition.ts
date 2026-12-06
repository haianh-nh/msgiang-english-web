import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { getSettings } from "@/lib/settings";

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
  const schedules = Array.isArray(klass?.official_class_schedules) ? klass.official_class_schedules : [];
  const days = new Set(
    schedules
      .map((s: any) => Number(s.day_of_week))
      .filter((n: number) => Number.isFinite(n) && n >= 0 && n <= 6),
  );
  if (!days.size) return 0;

  let count = 0;
  for (let d = start; d < end; d = addDays(d, 1)) {
    if (d < classStart) continue;
    if (classEnd && d > classEnd) continue;
    if (days.has(dayOfWeek(d))) count += schedules.filter((s: any) => Number(s.day_of_week) === dayOfWeek(d)).length;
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

export async function computeTuitionMonth(monthKey: string): Promise<TuitionMonth> {
  const supabase = supabaseAdmin();
  const settings = await getSettings();
  const unitPrice = Number(settings.tuition_per_session || 70000);

  const queryStarted = performance.now();
  const [classResult, statusResult, creditResult, adjustmentResult] = await Promise.all([
    supabase
      .from("official_classes")
      .select("id,name,status,start_date,end_date, official_students(id,status,tuition_regular_start_month), official_class_schedules(id,day_of_week,start_time,end_time,sort_order)")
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

  // Phase 7G: load historical unpaid rows only for students that are actually
  // present in the selected month's classes. The previous query scanned every
  // historical unpaid tuition row in the center.
  const scopedStudentIds = Array.from(new Set(
    monthClasses.flatMap((klass: any) =>
      (klass.official_students || [])
        .filter((student: any) => String(student.status || "active") !== "inactive")
        .map((student: any) => String(student.id)),
    ),
  ));
  const priorStatuses: any[] = [];
  const priorQueryStarted = performance.now();
  for (let i = 0; i < scopedStudentIds.length; i += 250) {
    const studentIds = scopedStudentIds.slice(i, i + 250);
    const priorResult = await supabase
      .from("official_tuition_status")
      .select("student_id,month_key,message_sent,material_fee,material_note,snapshot")
      .lt("month_key", monthKey)
      .neq("paid", true)
      .in("student_id", studentIds)
      .or("message_sent.eq.true,material_fee.gt.0,snapshot.not.is.null");
    if (priorResult.error) throw priorResult.error;
    priorStatuses.push(...(priorResult.data || []));
  }
  const priorQueryDuration = performance.now() - priorQueryStarted;

  const payments: Record<string, any> = {};
  const tuitionMessages: Record<string, any> = {};
  const currentStatusByStudent = new Map<string, any>();
  for (const s of statuses) {
    const sid = String(s.student_id);
    const key = `${monthKey}_${sid}`;
    currentStatusByStudent.set(sid, s);
    if (s.paid) payments[key] = { paid: true, at: s.paid_at, by: s.paid_by };
    if (s.message_sent) tuitionMessages[key] = { sent: true, at: s.message_sent_at, by: s.message_sent_by };
  }

  const creditByStudent: Record<string, { total: number; items: any[] }> = {};
  for (const c of credits) {
    const sid = String(c.student_id);
    const amount = Math.max(0, Math.round(Number(c.amount || 0)));
    creditByStudent[sid] ||= { total: 0, items: [] };
    creditByStudent[sid].total += amount;
    creditByStudent[sid].items.push({
      id: c.id,
      amount,
      classId: c.class_id,
      sourceSessionKey: c.source_session_key,
      sourceMonth: c.source_month,
      targetMonth: c.target_month,
      reason: c.reason || "",
      createdAt: c.created_at,
    });
  }

  const adjustmentByStudent: Record<string, { total: number; items: any[] }> = {};
  for (const item of adjustments) {
    const sid = String(item.student_id);
    const amount = Math.max(0, Math.round(Number(item.amount || 0)));
    adjustmentByStudent[sid] ||= { total: 0, items: [] };
    adjustmentByStudent[sid].total += amount;
    adjustmentByStudent[sid].items.push({
      id: item.id,
      type: item.adjustment_type,
      sourceMonth: item.source_month,
      targetMonth: item.target_month,
      enrollmentStartDate: item.enrollment_start_date,
      firstSessionKey: item.first_session_key,
      sessionDates: item.session_dates || [],
      sessionCount: Number(item.session_count || 0),
      unitPrice: Number(item.unit_price || 0),
      amount,
      note: item.note || "",
      status: item.status,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
    });
  }

  const previousDebtByStudent: Record<string, { total: number; months: any[] }> = {};
  for (const row of priorStatuses) {
    // A month is owed only once its invoice was sent (or a material fee was set). A stored
    // snapshot alone is not enough: "Đã nộp" then "Bỏ nộp" leaves one behind, and that
    // used to turn an invoice nobody sent into old debt.
    const hasCharge = !!row.message_sent || materialAmount(row) > 0;
    if (!hasCharge) continue;
    const amount = snapshotAmount(row);
    if (amount <= 0) continue;
    const sid = String(row.student_id);
    previousDebtByStudent[sid] ||= { total: 0, months: [] };
    previousDebtByStudent[sid].total += amount;
    previousDebtByStudent[sid].months.push({
      monthKey: row.month_key,
      amount,
      tuitionAmount: Number(row.snapshot?.tuitionAmount || row.snapshot?.baseTuition || 0),
      adjustmentAmount: Number(row.snapshot?.adjustmentAmount || 0),
      materialFee: materialAmount(row),
      creditAmount: Number(row.snapshot?.creditAmount || 0),
      plannedSessions: Number(row.snapshot?.plannedSessions || 0),
      materialNote: row.material_note || "",
    });
  }

  const rollups: Record<string, any> = {};
  for (const klass of monthClasses) {
    const classPlannedSessions = countPlannedSessionsForClass(klass, monthKey);
    const students = (klass.official_students || []).filter((s: any) => String(s.status || "active") !== "inactive");

    for (const st of students) {
      const sid = String(st.id);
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
      r.previousDebt = previousDebtByStudent[sid]?.total || 0;
      r.arrearsMonths = (previousDebtByStudent[sid]?.months || []).sort((a, b) => String(a.monthKey).localeCompare(String(b.monthKey)));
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
    r.previousDebt = previousDebtByStudent[sid]?.total || 0;
    r.arrearsMonths = previousDebtByStudent[sid]?.months || [];
    rollups[sid] = finalizeRollup(r);
  }

  const snapshots: Record<string, any> = {};
  for (const st of statuses) snapshots[String(st.student_id)] = st.snapshot || null;
  return { monthKey, unitPrice, rollups, payments, tuitionMessages, snapshots, timings: { queries: queryDuration, arrears: priorQueryDuration } };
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
};

/**
 * One line of the yearly summary. Each student counts with that month's own charge
 * (no carried debt, so a debt is never counted in two months). For a paid month with a
 * stored invoice, the invoice amount is used: that is what was actually collected.
 */
export function summarizeMonth(m: Pick<TuitionMonth, "monthKey" | "rollups" | "payments" | "tuitionMessages" | "snapshots">): YearMonthRow {
  const row: YearMonthRow = { monthKey: m.monthKey, students: 0, charges: 0, tuition: 0, adjustments: 0, materials: 0, credits: 0, collected: 0, outstanding: 0, paidStudents: 0, sentStudents: 0 };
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
  return row;
}

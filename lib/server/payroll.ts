import "server-only";
import { supabaseAdmin } from "@/lib/supabase";
import { getSettings } from "@/lib/settings";
import { rowsOn } from "@/lib/schedule-versions";
import { computePayroll, type Lesson, type PayLine, type PayrollInput } from "@/lib/payroll/compute";
import { mapRate, payrollStaff } from "@/lib/server/staff-pay";

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const hm = (v: unknown) => String(v || "").slice(0, 5);
const addDays = (d: string, n: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const monthRange = (month: string) => {
  const start = `${month}-01`;
  const d = new Date(`${start}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1);
  return { start, end: addDays(d.toISOString().slice(0, 10), -1) };
};
const isTutoringClass = (c: any) => String(c?.note || "").startsWith("__tutoring_session__");

/** Every lesson of the month: regular lessons from the schedule in force each day, dạy bù and học kèm. */
export async function lessonsOfMonth(month: string): Promise<Lesson[]> {
  const sb = supabaseAdmin();
  const { start, end } = monthRange(month);
  const [classesRes, makeupRes, cancelRes, attRes, subRes] = await Promise.all([
    sb.from("official_classes").select("id,name,status,note,is_one_on_one,start_date,end_date,teacher_id,assistant_teacher_id,official_class_schedules(day_of_week,start_time,end_time,sort_order,effective_from)"),
    sb.from("official_class_makeup_sessions").select("class_id,makeup_date,day_key,start_time,end_time,teacher_id,status,source_session_key").gte("makeup_date", start).lte("makeup_date", end).neq("status", "cancelled"),
    sb.from("official_session_cancellations").select("session_key,absence_type").gte("session_date", start).lte("session_date", end),
    sb.from("official_attendance_sessions").select("session_key,saved,first_saved_at").gte("session_date", start).lte("session_date", end),
    sb.from("official_session_substitutions").select("session_key,role,substitute_teacher_id").gte("session_date", start).lte("session_date", end),
  ]);
  for (const r of [classesRes, makeupRes, cancelRes, attRes, subRes]) if (r.error) throw r.error;

  const cancelled = new Map((cancelRes.data || []).map((c: any) => [c.session_key, c.absence_type === "teacher" ? "teacher" : "center"] as const));
  const attendance = new Map((attRes.data || []).map((a: any) => [a.session_key, a]));
  const subs = new Map<string, { teacher?: string; ta?: string }>();
  for (const s of subRes.data || []) subs.set(s.session_key, { ...(subs.get(s.session_key) || {}), [s.role]: String(s.substitute_teacher_id) });
  const classes = new Map((classesRes.data || []).map((c: any) => [String(c.id), c]));

  const lesson = (key: string, c: any, date: string, start: string, end: string, kind: Lesson["kind"], teacherId: string | null): Lesson => {
    const att: any = attendance.get(key);
    return {
      key, date, start, end, className: c?.name || "Lớp", kind, oneOnOne: !!c?.is_one_on_one,
      teacherId: teacherId || null, taId: c?.assistant_teacher_id ? String(c.assistant_teacher_id) : null,
      sub: subs.get(key) || {}, cancelled: (cancelled.get(key) as Lesson["cancelled"]) || null,
      firstSavedAt: att?.first_saved_at || null, attended: !!att?.saved,
    };
  };

  const out: Lesson[] = [];
  for (const c of classes.values()) {
    if (isTutoringClass(c)) continue;
    const rows = (c as any).official_class_schedules || [];
    for (let d = start; d <= end; d = addDays(d, 1)) {
      if (c.start_date && d < c.start_date) continue;
      if (c.end_date && d > c.end_date) continue;
      const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
      for (const s of rowsOn(rows, d)) {
        if (Number(s.day_of_week) !== dow) continue;
        const st = hm(s.start_time), en = hm(s.end_time);
        out.push(lesson(`${c.id}|${d}|${DAY[dow]}|${st}-${en}`, c, d, st, en, "regular", c.teacher_id ? String(c.teacher_id) : null));
      }
    }
  }
  for (const m of makeupRes.data || []) {
    const c = classes.get(String(m.class_id));
    const d = String(m.makeup_date), st = hm(m.start_time), en = hm(m.end_time);
    const key = `${m.class_id}|${d}|${DAY[new Date(`${d}T12:00:00Z`).getUTCDay()]}|${st}-${en}`;
    const kind = String(m.source_session_key || "").startsWith("tutoring:") ? "tutoring" : "class_makeup";
    out.push(lesson(key, c, d, st, en, kind, m.teacher_id ? String(m.teacher_id) : c?.teacher_id ? String(c.teacher_id) : null));
  }
  // Attendance saved under a slot the current schedule no longer produces (a schedule edited
  // before versioning, or a lesson moved by hand) is still a lesson that was taught.
  const known = new Set(out.map((l) => l.key));
  for (const a of attRes.data || []) {
    const key = String(a.session_key || "");
    if (!a.saved || known.has(key)) continue;
    const [cid, d, , time] = key.split("|");
    const c = classes.get(cid);
    const [st, en] = String(time || "").split("-");
    if (!c || !d || !st || !en) continue;
    out.push(lesson(key, c, d, st, en, isTutoringClass(c) ? "tutoring" : "regular", c.teacher_id ? String(c.teacher_id) : null));
    known.add(key);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
}

export type PayrollRow = {
  teacherId: string; name: string; status: "open" | "closed" | "paid";
  line: PayLine; closedAt: string | null; paidAt: string | null;
};

/** The month for everyone (Admin) — closed months come from their snapshot. */
export async function payrollMonth(month: string, nowMs = Date.now()): Promise<PayrollRow[]> {
  const sb = supabaseAdmin();
  const [lessons, staff, settings, ratesRes, reimbRes, adjRes, closedRes, cardsRes] = await Promise.all([
    lessonsOfMonth(month),
    payrollStaff(),
    getSettings({ force: true }),
    sb.from("official_staff_pay_rates").select("*"),
    sb.from("official_reimbursements").select("id,teacher_id,amount,purpose").eq("status", "approved").eq("payroll_month", month),
    sb.from("official_payroll_adjustments").select("id,teacher_id,amount,note").eq("month", month),
    sb.from("official_payrolls").select("*").eq("month", month),
    sb.from("official_teachers").select("id,name,user_id"),
  ]);
  for (const r of [ratesRes, reimbRes, adjRes, closedRes, cardsRes]) if (r.error) throw r.error;

  const input: PayrollInput = {
    month, nowMs, lessons, rates: (ratesRes.data || []).map(mapRate),
    penalty: { amount: Number(settings.late_attendance_penalty || 0), from: settings.late_penalty_from },
    reimbursements: (reimbRes.data || []).map((r: any) => ({ id: r.id, teacherId: String(r.teacher_id), amount: Number(r.amount), purpose: r.purpose })),
    adjustments: (adjRes.data || []).map((a: any) => ({ id: a.id, teacherId: String(a.teacher_id), amount: Number(a.amount), note: a.note })),
  };
  const lines = computePayroll(input);

  // Paid people: every non-admin account with a card, plus anyone the lessons name.
  const names = new Map((cardsRes.data || []).map((c: any) => [String(c.id), c.name]));
  const adminCards = new Set((cardsRes.data || []).filter((c: any) => !staff.some((s) => s.teacherId === String(c.id)) && c.user_id).map((c: any) => String(c.id)));
  const ids = new Set<string>([...staff.map((s) => s.teacherId).filter(Boolean) as string[], ...Object.keys(lines)]);
  const closed = new Map((closedRes.data || []).map((p: any) => [String(p.teacher_id), p]));

  const rows: PayrollRow[] = [];
  for (const id of ids) {
    if (adminCards.has(id)) continue; // Admin has no payroll
    const snap: any = closed.get(id);
    const line = snap ? (snap.snapshot as PayLine) : lines[id] || computePayroll({ ...input, lessons: [], reimbursements: [], adjustments: [], rates: input.rates.filter((r) => r.teacherId === id) })[id] || emptyLine(id);
    rows.push({
      teacherId: id, name: names.get(id) || "Nhân viên", line,
      status: snap ? (snap.status === "paid" ? "paid" : "closed") : "open",
      closedAt: snap?.closed_at || null, paidAt: snap?.paid_at || null,
    });
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

function emptyLine(id: string): PayLine {
  return { teacherId: id, rate: null, payType: null, base: 0, hours: 0, items: [], penalties: 0, reimbursements: 0, adjustments: 0, reimbursementItems: [], adjustmentItems: [], total: 0, unattended: [], missingRate: true };
}

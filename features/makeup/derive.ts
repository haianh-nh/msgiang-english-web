// Status rules of the Học bù screen, ported from public/v15/modules/makeup.js.
// A month card is the month of the MISSED lesson, also when the makeup falls later.

export type Absence = {
  id: string; studentId: string; sourceClassId: string; sourceSessionKey?: string; sourceSessionLabel?: string;
  reason?: string; status?: string; createdAt?: string;
};
export type Plan = {
  id: string; absenceId?: string; studentId: string; sourceClassId?: string; sourceSessionKey?: string;
  targetClassId?: string; targetSessionKey?: string; status?: string; createdAt?: string;
};
type AttRow = { status?: string };
export type MakeupState = {
  month?: string;
  deleted?: boolean;
  deletedMonths?: string[];
  absenceRecords?: Absence[];
  makeupPlans?: Plan[];
  supportClasses?: { id: string; name?: string; status?: string }[];
  attendanceSessions?: Record<string, { saved?: boolean; rows?: Record<string, AttRow> } | undefined>;
  students?: Record<string, { id: string; name: string; classId: string; studyNote?: string } | undefined>;
};

const DAYS: Record<string, string> = { Mon: "Thứ 2", Tue: "Thứ 3", Wed: "Thứ 4", Thu: "Thứ 5", Fri: "Thứ 6", Sat: "Thứ 7", Sun: "Chủ nhật" };

export function monthOfKey(key?: string): string {
  const date = String(key || "").split("|")[1] || "";
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.slice(0, 7) : "";
}
export const absenceMonth = (a: Absence) => monthOfKey(a.sourceSessionKey) || String(a.createdAt || "").slice(0, 7);
export const planMonth = (p: Plan) => monthOfKey(p.sourceSessionKey) || monthOfKey(p.targetSessionKey) || String(p.createdAt || "").slice(0, 7);

/** "Thứ 2 30/11/2026 • 17:30 - 19:00" from a session key. */
export function labelOfKey(key?: string): string {
  const [, date, day, time] = String(key || "").split("|");
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const [y, m, d] = date.split("-");
  const [a, b] = String(time || "").split("-");
  return `${DAYS[day] || day || ""} ${d}/${m}/${y}${a ? ` • ${a} - ${b}` : ""}`.trim();
}

/** "Tháng 12/2026" */
export const monthLabel = (m: string) => (m ? `Tháng ${m.slice(5)}/${m.slice(0, 4)}` : "");

function attendanceRow(p: Plan, st: MakeupState): AttRow | null {
  if (!p.targetSessionKey) return null;
  const rec = st.attendanceSessions?.["att_" + p.targetSessionKey];
  if (!rec?.saved) return null;
  return rec.rows?.[`makeup_${p.studentId}`] || rec.rows?.[`manual_makeup_${p.studentId}`] || null;
}
export function planCompleted(p: Plan, st: MakeupState) {
  if (p.status === "completed") return true;
  const row = attendanceRow(p, st);
  return !!row && (row.status === "present" || row.status === "late");
}
export function planMissed(p: Plan, st: MakeupState) {
  return !planCompleted(p, st) && attendanceRow(p, st)?.status === "absent";
}
const cancelledBySourceCorrection = (p: Plan, st: MakeupState) =>
  p.status === "cancelled" && !!p.absenceId && !(st.absenceRecords || []).some((a) => a.id === p.absenceId);

export function absenceStatus(absenceId: string, st: MakeupState): "completed" | "scheduled" | "pending" {
  const plans = (st.makeupPlans || []).filter((p) => p.absenceId === absenceId);
  if (plans.some((p) => planCompleted(p, st))) return "completed";
  if (plans.some((p) => (p.status || "scheduled") === "scheduled" && !planMissed(p, st))) return "scheduled";
  return "pending";
}

export type PendingRow = { absence: Absence; studentName: string; studyNote?: string; sourceClassName: string; month: string; label: string };
export type PlanRow = { plan: Plan; studentName: string; studyNote?: string; sourceClassName: string; targetClassName: string; month: string; targetMonth: string };

function names(st: MakeupState) {
  const cls = new Map((st.supportClasses || []).map((c) => [c.id, c.name || ""]));
  return {
    student: (id: string) => st.students?.[id]?.name || "Học sinh",
    cls: (id?: string) => (id && cls.get(id)) || "Lớp",
  };
}

/** Pending absences; month = "" means every month that was not deleted. */
export function pendingRows(st: MakeupState, month = ""): PendingRow[] {
  const deleted = new Set(st.deletedMonths || []);
  const n = names(st);
  return (st.absenceRecords || [])
    .filter((a) => !deleted.has(absenceMonth(a)) && (!month || absenceMonth(a) === month))
    .filter((a) => absenceStatus(a.id, st) === "pending")
    // Students deleted from the system are hidden, as in the old app.
    .filter((a) => !!st.students?.[a.studentId])
    .map((a) => ({
      absence: a, studentName: n.student(a.studentId), studyNote: st.students?.[a.studentId]?.studyNote || "", sourceClassName: n.cls(a.sourceClassId),
      month: absenceMonth(a), label: labelOfKey(a.sourceSessionKey) || a.sourceSessionLabel || "",
    }))
    .sort((x, y) => String(x.absence.sourceSessionKey || "").split("|")[1]?.localeCompare(String(y.absence.sourceSessionKey || "").split("|")[1] || "") || x.sourceClassName.localeCompare(y.sourceClassName, "vi", { numeric: true }) || x.studentName.localeCompare(y.studentName, "vi"));
}

function planRows(st: MakeupState, month: string, keep: (p: Plan) => boolean): PlanRow[] {
  const n = names(st);
  return (st.makeupPlans || [])
    .filter((p) => !cancelledBySourceCorrection(p, st) && planMonth(p) === month && keep(p) && !!st.students?.[p.studentId])
    .map((p) => ({
      plan: p, studentName: n.student(p.studentId), studyNote: st.students?.[p.studentId]?.studyNote || "", sourceClassName: n.cls(p.sourceClassId), targetClassName: n.cls(p.targetClassId),
      month: planMonth(p), targetMonth: monthOfKey(p.targetSessionKey),
    }));
}

export function monthView(st: MakeupState, month: string) {
  if (st.deleted || (st.deletedMonths || []).includes(month)) return { absences: 0, pending: [], active: [], completed: [] };
  const byTarget = (a: PlanRow, b: PlanRow) => String(a.plan.targetSessionKey || "").split("|")[1]?.localeCompare(String(b.plan.targetSessionKey || "").split("|")[1] || "") || a.studentName.localeCompare(b.studentName, "vi");
  return {
    absences: (st.absenceRecords || []).filter((a) => absenceMonth(a) === month && !!st.students?.[a.studentId]).length,
    pending: pendingRows(st, month),
    active: planRows(st, month, (p) => (p.status || "scheduled") === "scheduled" && !planCompleted(p, st) && !planMissed(p, st)).sort(byTarget),
    completed: planRows(st, month, (p) => planCompleted(p, st)).sort((a, b) => -byTarget(a, b)),
  };
}

/** Case- and accent-insensitive search over the given texts. */
export function matches(query: string, ...texts: (string | undefined)[]) {
  const norm = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
  const q = norm(query.trim());
  return !q || norm(texts.filter(Boolean).join(" ")).includes(q);
}

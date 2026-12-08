import { canManage, type SessionUser } from "@/lib/client/roles";
import { dayLabel, vnTime, type AttendanceRecord, type ScheduleData, type WeekClass, type WeekSession } from "./week";

export type RosterRow = {
  rowKey: string;
  studentId: string;
  name: string;
  type: "official" | "makeup";
  sourceClassName: string;
  planStatus?: string;
  /** Tình trạng học: a short note for the teacher. */
  studyNote?: string;
};

export type DraftRow = { status?: "present" | "late" | "absent"; note?: string };

/** Same rule as attendanceWindowInfo(): open from the lesson start to 23:59 that day (Vietnam time). */
export function attendanceWindow(s: WeekSession, nowMs: number) {
  const openAt = vnTime(s.date, s.start);
  const closeAt = Date.parse(`${s.date}T23:59:59.999+07:00`);
  return { open: !s.cancelled && nowMs >= openAt && nowMs <= closeAt, isEarly: nowMs < openAt, isLate: nowMs > closeAt, cancelled: s.cancelled };
}

/**
 * Same rule as attendanceCanEditSession(): nobody saves before the start;
 * teachers only inside the window; Admin/Quản lí/Lễ tân any time after the start.
 * A saved record needs an explicit "Sửa" (forceEdit).
 */
export function canEditAttendance(user: SessionUser, s: WeekSession, record: AttendanceRecord | undefined, forceEdit: boolean, nowMs: number): boolean {
  const w = attendanceWindow(s, nowMs);
  if (w.cancelled || w.isEarly) return false;
  const unsaved = !record?.saved;
  if (canManage(user)) return forceEdit || unsaved || !!record?.editable;
  return w.open && (forceEdit || unsaved || !!record?.editable);
}

/** Who can press "Sửa điểm danh" on a saved record. */
export function canReopenAttendance(user: SessionUser, s: WeekSession, nowMs: number): boolean {
  const w = attendanceWindow(s, nowMs);
  if (w.cancelled || w.isEarly) return false;
  return canManage(user) || w.open;
}

export function buildRoster(s: WeekSession, classes: WeekClass[], schedule: ScheduleData): RosterRow[] {
  const cls = classes.find((c) => c.id === s.classId);
  const record = schedule?.attendanceSessions?.["att_" + s.key];
  const officialStudents = cls?.students || s.snapshotStudents || [];
  const official: RosterRow[] = officialStudents.map((st) => ({
    rowKey: `official_${st.id}`, studentId: st.id, name: st.name || "Học sinh", type: "official", sourceClassName: cls?.name || s.className,
    studyNote: (st as { studyNote?: string }).studyNote || "",
  }));

  const seen = new Set(official.map((r) => r.rowKey));
  const makeup: RosterRow[] = [];
  for (const p of schedule?.makeupPlans || []) {
    if (p.targetSessionKey !== s.key) continue;
    const status = String(p.status || "scheduled");
    const markedAbsent = record?.rows?.[`makeup_${p.studentId}`]?.status === "absent";
    // Plans removed by hand (not a real "missed makeup") are no longer part of this lesson.
    if (status === "cancelled" && !markedAbsent) continue;
    const rowKey = `makeup_${p.studentId}`;
    if (seen.has(rowKey)) continue;
    seen.add(rowKey);
    const info = schedule?.makeupStudents?.[p.studentId];
    const fallbackClass = classes.find((c) => c.id === p.sourceClassId);
    const fallbackStudent = fallbackClass?.students?.find((st) => st.id === p.studentId);
    makeup.push({
      rowKey, studentId: p.studentId, type: "makeup", planStatus: status,
      name: info?.name || fallbackStudent?.name || "Học sinh học bù",
      sourceClassName: info?.className || fallbackClass?.name || "",
      studyNote: info?.studyNote || (fallbackStudent as { studyNote?: string } | undefined)?.studyNote || "",
    });
  }
  return [...official, ...makeup.sort((a, b) => a.name.localeCompare(b.name, "vi"))];
}

export function sessionLabel(s: WeekSession) {
  const [y, m, d] = s.date.split("-");
  return `${dayLabel(s.day)} ${d}/${m}/${y} • ${s.start} - ${s.end}`;
}

export function buildSavePayload(s: WeekSession, roster: RosterRow[], draft: Record<string, DraftRow>, capacity: number) {
  const rows: Record<string, { studentId: string; type: string; status: string; note: string }> = {};
  for (const r of roster) {
    const d = draft[r.rowKey] || {};
    rows[r.rowKey] = { studentId: r.studentId, type: r.type, status: d.status || "present", note: d.note || "" };
  }
  return {
    sessionKey: s.key,
    classId: s.classId,
    date: s.date,
    day: s.day,
    start: s.start,
    end: s.end,
    type: s.kind === "regular" ? "regular" : "class_makeup",
    sessionLabel: sessionLabel(s),
    rows,
    manualMakeups: [] as unknown[],
    pendingMakeupPlans: [] as unknown[],
    capacity,
  };
}

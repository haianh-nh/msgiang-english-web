import { describe, expect, it } from "vitest";
import { attendanceSummary, timeRows, buildWeekSessions, sessionStatus, weekDays, weekStartOf } from "@/features/schedule/week";
import { attendanceWindow, buildRoster, buildSavePayload, canEditAttendance } from "@/features/schedule/attendance";
import type { SessionUser } from "@/lib/client/roles";

const admin: SessionUser = { id: "ua", name: "A", phone: "01", email: "", roles: ["admin"], status: "active", mustChangePassword: false };
const teacher: SessionUser = { id: "ut", name: "T", phone: "02", email: "", roles: ["teacher"], status: "active", mustChangePassword: false };
const teachers = [{ id: "t1", userId: "ut", phone: "02", name: "Cô T" }, { id: "t2", userId: "x", phone: "03", name: "Thầy X" }];
const classes = [
  { id: "c1", name: "G3.1", teacherId: "t1", taId: null, teacher: "Cô T", time: "17h30 - 19h00 Mon; Thu", status: "active", startDate: "2026-06-01", endDate: "", students: [{ id: "s1", name: "An" }, { id: "s2", name: "Bình" }] },
  { id: "c2", name: "G4.1", teacherId: "t2", taId: null, teacher: "Thầy X", time: "18h - 19h30 Tue", status: "active", startDate: "2026-06-01", endDate: "", students: [{ id: "s3", name: "Chi" }] },
];
const WEEK = "2026-11-30"; // Monday
const vn = (ymdhm: string) => Date.parse(`${ymdhm}:00+07:00`);

describe("week helpers", () => {
  it("week starts on Monday", () => {
    expect(weekStartOf("2026-12-06")).toBe("2026-11-30");
    expect(weekStartOf("2026-11-30")).toBe("2026-11-30");
  });
  it("7 days across months", () => expect(weekDays(WEEK).map((d) => d.date)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]));
});

describe("buildWeekSessions", () => {
  const schedule = {
    classCancellations: { "c1|2026-12-03|Thu|17:30-19:00": { classId: "c1", reason: "GV ốm" } },
    classMakeupSessions: [{ id: "m1", classId: "c1", className: "G3.1", teacherId: "t1", sourceSessionKey: "c1|2026-12-03|Thu|17:30-19:00", date: "2026-12-05", day: "Sat", start: "09:00", end: "10:30", sessionKind: "class_makeup" }],
  };
  it("admin: regular + cancelled + makeup", () => {
    const rows = buildWeekSessions({ classes, teachers, schedule, user: admin, weekStart: WEEK });
    expect(rows.map((r) => [r.date, r.className, r.kind, r.cancelled])).toEqual([
      ["2026-11-30", "G3.1", "regular", false],
      ["2026-12-01", "G4.1", "regular", false],
      ["2026-12-03", "G3.1", "regular", true],
      ["2026-12-05", "G3.1", "class_makeup", false],
    ]);
    expect(rows[2].cancelReason).toBe("GV ốm");
    expect(rows[3].key).toBe("c1|2026-12-05|Sat|09:00-10:30");
  });
  it("tutoring class missing from /api/classes uses the session snapshot", () => {
    const sch = { classMakeupSessions: [{ id: "k1", classId: "cx", className: "Học kèm", date: "2026-12-02", start: "18:00", end: "18:30", sessionKind: "tutoring", classSnapshot: { students: [{ id: "s5", name: "Gia" }] } }] };
    const [row] = buildWeekSessions({ classes, teachers, schedule: sch, user: admin, weekStart: WEEK }).filter((r) => r.kind === "tutoring");
    expect(row.studentCount).toBe(1);
    expect(buildRoster(row, classes, sch).map((r) => r.name)).toEqual(["Gia"]);
  });
  it("teacher only sees own classes", () => {
    const rows = buildWeekSessions({ classes, teachers, schedule: null, user: teacher, weekStart: WEEK });
    expect(rows.map((r) => r.className)).toEqual(["G3.1", "G3.1"]);
  });
});

describe("sessionStatus", () => {
  const s = buildWeekSessions({ classes, teachers, schedule: null, user: admin, weekStart: WEEK })[0]; // Mon 17:30-19:00
  it("todo before start", () => expect(sessionStatus(s, vn("2026-11-30T17:00"), {}).key).toBe("todo"));
  it("live during", () => expect(sessionStatus(s, vn("2026-11-30T18:00"), {}).key).toBe("live"));
  it("unattended after end without saved attendance", () => expect(sessionStatus(s, vn("2026-11-30T19:30"), {}).key).toBe("unattended"));
  it("done after end with saved attendance", () =>
    expect(sessionStatus(s, vn("2026-11-30T19:30"), { ["att_" + s.key]: { saved: true } }).key).toBe("done"));
  it("cancelled wins", () => expect(sessionStatus({ ...s, cancelled: true }, vn("2026-11-30T19:30"), {}).key).toBe("cancelled"));
});

describe("attendance rules", () => {
  const s = buildWeekSessions({ classes, teachers, schedule: null, user: admin, weekStart: WEEK })[0];
  it("window opens at start and closes 23:59 same day", () => {
    expect(attendanceWindow(s, vn("2026-11-30T17:29")).isEarly).toBe(true);
    expect(attendanceWindow(s, vn("2026-11-30T17:30")).open).toBe(true);
    expect(attendanceWindow(s, vn("2026-11-30T23:59")).open).toBe(true);
    expect(attendanceWindow(s, vn("2026-12-01T00:00")).isLate).toBe(true);
  });
  const fresh = { saved: false };
  const saved = { saved: true };
  it("nobody can save before start", () => {
    expect(canEditAttendance(admin, s, fresh, true, vn("2026-11-30T17:00"))).toBe(false);
    expect(canEditAttendance(teacher, s, fresh, true, vn("2026-11-30T17:00"))).toBe(false);
  });
  it("teacher: inside window only", () => {
    expect(canEditAttendance(teacher, s, fresh, false, vn("2026-11-30T18:00"))).toBe(true);
    expect(canEditAttendance(teacher, s, fresh, false, vn("2026-12-01T08:00"))).toBe(false);
  });
  it("teacher: saved record needs explicit edit inside window", () => {
    expect(canEditAttendance(teacher, s, saved, false, vn("2026-11-30T18:00"))).toBe(false);
    expect(canEditAttendance(teacher, s, saved, true, vn("2026-11-30T18:00"))).toBe(true);
  });
  it("admin: can edit a closed day after explicit edit", () => {
    expect(canEditAttendance(admin, s, saved, false, vn("2026-12-03T08:00"))).toBe(false);
    expect(canEditAttendance(admin, s, saved, true, vn("2026-12-03T08:00"))).toBe(true);
    expect(canEditAttendance(admin, s, fresh, false, vn("2026-12-03T08:00"))).toBe(true);
  });
  it("cancelled session cannot be edited", () => expect(canEditAttendance(admin, { ...s, cancelled: true }, fresh, true, vn("2026-11-30T18:00"))).toBe(false));
});

describe("roster and payload", () => {
  const s = buildWeekSessions({ classes, teachers, schedule: null, user: admin, weekStart: WEEK })[0];
  const schedule = {
    makeupPlans: [
      { id: "p1", studentId: "s9", sourceClassId: "c7", targetSessionKey: s.key, status: "scheduled", absenceId: "a1" },
      { id: "p2", studentId: "s8", sourceClassId: "c7", targetSessionKey: s.key, status: "cancelled", absenceId: "a2" },
      { id: "p3", studentId: "s3", sourceClassId: "c2", targetSessionKey: "other", status: "scheduled" },
    ],
    makeupStudents: { s9: { id: "s9", name: "Dũng", classId: "c7", className: "G3.2" }, s8: { id: "s8", name: "Em", classId: "c7", className: "G3.2" } },
    attendanceSessions: {},
  };
  it("official students then makeup students from other classes (names from makeupStudents)", () => {
    const r = buildRoster(s, classes, schedule);
    expect(r.map((x) => [x.studentId, x.name, x.type, x.sourceClassName])).toEqual([
      ["s1", "An", "official", "G3.1"],
      ["s2", "Bình", "official", "G3.1"],
      ["s9", "Dũng", "makeup", "G3.2"],
    ]);
  });
  it("each row carries the student's Tình trạng học, visiting makeup students included", () => {
    const withNotes = classes.map((c) => (c.id === "c1" ? { ...c, students: [{ id: "s1", name: "An", studyNote: "Yếu phần đọc" }, { id: "s2", name: "Bình" }] } : c));
    const sch = { ...schedule, makeupStudents: { ...schedule.makeupStudents, s9: { ...schedule.makeupStudents.s9, studyNote: "Học tốt" } } };
    expect(buildRoster(s, withNotes as any, sch as any).map((x) => [x.studentId, x.studyNote || ""])).toEqual([["s1", "Yếu phần đọc"], ["s2", ""], ["s9", "Học tốt"]]);
  });
  it("a cancelled plan stays only when the student was marked absent in this session", () => {
    const withMiss = { ...schedule, attendanceSessions: { ["att_" + s.key]: { saved: true, rows: { makeup_s8: { studentId: "s8", type: "makeup", status: "absent" } } } } };
    expect(buildRoster(s, classes, withMiss).map((x) => x.studentId)).toContain("s8");
  });
  it("payload fills defaults with present and keeps choices", () => {
    const roster = buildRoster(s, classes, schedule);
    const p = buildSavePayload(s, roster, { official_s2: { status: "absent", note: "ốm" } }, 20);
    expect(p).toMatchObject({ sessionKey: s.key, classId: "c1", date: "2026-11-30", day: "Mon", start: "17:30", end: "19:00", type: "regular", capacity: 20 });
    expect(p.rows).toEqual({
      official_s1: { studentId: "s1", type: "official", status: "present", note: "" },
      official_s2: { studentId: "s2", type: "official", status: "absent", note: "ốm" },
      makeup_s9: { studentId: "s9", type: "makeup", status: "present", note: "" },
    });
    expect(p.sessionLabel).toBe("Thứ 2 30/11/2026 • 17:30 - 19:00");
  });
});

describe("attendanceSummary / timeRows", () => {
  it("counts absent and late only for saved records", () => {
    expect(attendanceSummary(undefined)).toBeNull();
    expect(attendanceSummary({ saved: false, rows: {} })).toBeNull();
    expect(attendanceSummary({ saved: true, rows: {
      a: { studentId: "1", type: "official", status: "present" },
      b: { studentId: "2", type: "official", status: "absent" },
      c: { studentId: "3", type: "makeup", status: "late" },
    } })).toEqual({ total: 3, absent: 1, late: 1 });
  });
  it("lists distinct start times in order", () => {
    expect(timeRows([{ start: "17:30" }, { start: "09:00" }, { start: "17:30" }] as any)).toEqual(["09:00", "17:30"]);
  });
});

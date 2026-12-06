import { describe, expect, it } from "vitest";
import { parseClassSessions, sessionKey } from "@/features/schedule/sessions";
import { classStats, makeupPending, myTeacherIds, todaySessions, tuitionSummary } from "@/features/overview/derive";
import type { SessionUser } from "@/lib/client/roles";

const admin: SessionUser = { id: "u-admin", name: "Admin", phone: "0901", email: "", roles: ["admin"], status: "active", mustChangePassword: false };
const teacherA: SessionUser = { id: "u-a", name: "Cô A", phone: "0902", email: "", roles: ["teacher"], status: "active", mustChangePassword: false };

const teachers = [
  { id: "t-a", userId: "u-a", name: "Cô A", phone: "0902" },
  { id: "t-a-old", userId: "", name: "Cô A (cũ)", phone: "0902" },
  { id: "t-b", userId: "u-b", name: "Thầy B", phone: "0903" },
];

const classes = [
  { id: "c1", name: "G3.1", teacherId: "t-a", taId: null, time: "17h30 - 19h00 Mon; Thu", status: "active", startDate: "2026-06-01", endDate: "", students: [{ id: "s1" }, { id: "s2" }] },
  { id: "c2", name: "G4.2", teacherId: "t-b", taId: "t-a-old", time: "18h - 19h30 Mon, Wed", status: "active", startDate: "2026-06-01", endDate: "", students: [{ id: "s3" }] },
  { id: "c3", name: "G5.1", teacherId: "t-b", taId: null, time: "8h00 - 9h30 Mon", status: "active", startDate: "2026-06-01", endDate: "", students: [{ id: "s4" }, { id: "s5" }, { id: "s6" }] },
  { id: "c4", name: "Lớp cũ", teacherId: "t-a", taId: null, time: "17h - 18h Mon", status: "ended", startDate: "2026-01-01", endDate: "2026-05-30", students: [{ id: "s7" }] },
  { id: "c5", name: "G1.1 (mở sau)", teacherId: "t-b", taId: null, time: "17h - 18h Mon", status: "active", startDate: "2027-01-05", endDate: "", students: [] },
];

const MONDAY = "2026-12-07";

describe("parseClassSessions (same rules as the old app)", () => {
  it("carries the time range over to a later segment with only days", () =>
    expect(parseClassSessions("17h30 - 19h00 Mon; Thu")).toEqual([
      { day: "Mon", start: "17:30", end: "19:00" },
      { day: "Thu", start: "17:30", end: "19:00" },
    ]));
  it("handles hours without minutes and several days", () =>
    expect(parseClassSessions("18h - 19h30 Mon, Wed")).toEqual([
      { day: "Mon", start: "18:00", end: "19:30" },
      { day: "Wed", start: "18:00", end: "19:30" },
    ]));
  it("session key format", () => expect(sessionKey("c1", MONDAY, "Mon", "17:30", "19:00")).toBe("c1|2026-12-07|Mon|17:30-19:00"));
});

describe("myTeacherIds", () => {
  it("includes duplicate teacher rows that share the phone", () => expect(myTeacherIds(teacherA, teachers).sort()).toEqual(["t-a", "t-a-old"]));
});

describe("todaySessions", () => {
  const schedule = {
    classCancellations: { "c3|2026-12-07|Mon|08:00-09:30": { classId: "c3" } },
    classMakeupSessions: [
      { id: "m1", classId: "c2", className: "G4.2", teacherId: "t-b", date: MONDAY, start: "09:00", end: "10:00", sessionKind: "class_makeup" },
      { id: "m2", classId: "c9", className: "Kèm 1-1", teacherId: "t-b", date: "2026-12-08", start: "09:00", end: "10:00", sessionKind: "tutoring" },
    ],
    attendanceSessions: { "att_c1|2026-12-07|Mon|17:30-19:00": { saved: true } },
  };

  it("admin sees all classes of the day, minus cancelled, plus makeups, sorted by time", () => {
    const rows = todaySessions({ classes, teachers, schedule, user: admin, today: MONDAY });
    expect(rows.map((r) => [r.className, r.start, r.kind])).toEqual([
      ["G4.2", "09:00", "class_makeup"],
      ["G3.1", "17:30", "regular"],
      ["G4.2", "18:00", "regular"],
    ]);
  });

  it("marks attendance already saved", () => {
    const rows = todaySessions({ classes, teachers, schedule, user: admin, today: MONDAY });
    expect(rows.find((r) => r.className === "G3.1")?.attendanceSaved).toBe(true);
    expect(rows.find((r) => r.start === "18:00")?.attendanceSaved).toBe(false);
  });

  it("teacher only sees classes they teach or assist", () => {
    const rows = todaySessions({ classes, teachers, schedule: { ...schedule, classMakeupSessions: [] }, user: teacherA, today: MONDAY });
    expect(rows.map((r) => r.className)).toEqual(["G3.1", "G4.2"]);
  });

  it("skips ended classes and classes not started yet", () => {
    const rows = todaySessions({ classes, teachers, schedule: null, user: admin, today: MONDAY });
    expect(rows.map((r) => r.className)).not.toContain("Lớp cũ");
    expect(rows.map((r) => r.className)).not.toContain("G1.1 (mở sau)");
  });
});

describe("classStats", () => {
  it("admin counts active classes and their students", () => expect(classStats(classes, teachers, admin)).toEqual({ classCount: 4, studentCount: 6 }));
  it("teacher counts only own active classes", () => expect(classStats(classes, teachers, teacherA)).toEqual({ classCount: 2, studentCount: 3 }));
});

describe("makeupPending", () => {
  const state = {
    absenceRecords: [
      { id: "a1", status: "pending", sourceClassId: "c1" },
      { id: "a2", status: "pending", sourceClassId: "c3" },
      { id: "a3", status: "scheduled", sourceClassId: "c1" },
    ],
  };
  it("managers see every pending absence", () => expect(makeupPending(state, classes, teachers, admin)).toBe(2));
  it("teachers see pending absences of their classes", () => expect(makeupPending(state, classes, teachers, teacherA)).toBe(1));
  it("empty state", () => expect(makeupPending(null, classes, teachers, admin)).toBe(0));
});

describe("tuitionSummary", () => {
  const state = {
    monthKey: "2026-12",
    rollups: { s1: { amount: 1200000 }, s2: { amount: 800000 }, s3: { amount: 0 }, s4: { amount: 500000 } },
    payments: { "2026-12_s2": { paid: true } },
  };
  it("counts and sums unpaid amounts", () =>
    expect(tuitionSummary(state)).toEqual({ dueCount: 3, paidCount: 1, unpaidCount: 2, unpaidAmount: 1700000, totalAmount: 2500000 }));
  it("empty", () => expect(tuitionSummary(null)).toEqual({ dueCount: 0, paidCount: 0, unpaidCount: 0, unpaidAmount: 0, totalAmount: 0 }));
});

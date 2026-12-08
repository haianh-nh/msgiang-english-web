import { describe, expect, it } from "vitest";
import { absenceMonth, absenceStatus, labelOfKey, matches, monthView, pendingRows, type MakeupState } from "@/features/makeup/derive";

const k = (cls: string, date: string, day = "Mon", t = "17:30-19:00") => `${cls}|${date}|${day}|${t}`;

const st: MakeupState = {
  students: { s1: { id: "s1", name: "An", classId: "c1" }, s2: { id: "s2", name: "Bình", classId: "c1" }, s3: { id: "s3", name: "Chi", classId: "c2" }, s4: { id: "s4", name: "Dũng", classId: "c2" } },
  supportClasses: [{ id: "c1", name: "G3.1" }, { id: "c2", name: "G3.2" }],
  absenceRecords: [
    { id: "a1", studentId: "s1", sourceClassId: "c1", sourceSessionKey: k("c1", "2026-11-30") },           // pending
    { id: "a2", studentId: "s2", sourceClassId: "c1", sourceSessionKey: k("c1", "2026-11-30") },           // scheduled
    { id: "a3", studentId: "s3", sourceClassId: "c2", sourceSessionKey: k("c2", "2026-11-28", "Sat") },    // completed via attendance
    { id: "a4", studentId: "s4", sourceClassId: "c2", sourceSessionKey: k("c2", "2026-10-20", "Tue") },    // October, missed makeup -> pending again
  ],
  makeupPlans: [
    { id: "p2", absenceId: "a2", studentId: "s2", sourceClassId: "c1", sourceSessionKey: k("c1", "2026-11-30"), targetClassId: "c2", targetSessionKey: k("c2", "2026-12-12", "Sat"), status: "scheduled" },
    { id: "p3", absenceId: "a3", studentId: "s3", sourceClassId: "c2", sourceSessionKey: k("c2", "2026-11-28", "Sat"), targetClassId: "c1", targetSessionKey: k("c1", "2026-12-03", "Thu"), status: "scheduled" },
    { id: "p4", absenceId: "a4", studentId: "s4", sourceClassId: "c2", sourceSessionKey: k("c2", "2026-10-20", "Tue"), targetClassId: "c1", targetSessionKey: k("c1", "2026-10-26"), status: "scheduled" },
    { id: "px", absenceId: "gone", studentId: "s1", status: "cancelled", sourceSessionKey: k("c1", "2026-11-02") },
  ],
  attendanceSessions: {
    ["att_" + k("c1", "2026-12-03", "Thu")]: { saved: true, rows: { makeup_s3: { status: "late" } } },
    ["att_" + k("c1", "2026-10-26")]: { saved: true, rows: { makeup_s4: { status: "absent" } } },
  },
};

describe("makeup derive", () => {
  it("absence status follows the plans and the makeup attendance", () => {
    expect(absenceStatus("a1", st)).toBe("pending");
    expect(absenceStatus("a2", st)).toBe("scheduled");
    expect(absenceStatus("a3", st)).toBe("completed");
    expect(absenceStatus("a4", st)).toBe("pending");
  });

  it("the month view groups by the month of the missed lesson", () => {
    const v = monthView(st, "2026-11");
    expect(v.absences).toBe(3);
    expect(v.pending.map((r) => r.studentName)).toEqual(["An"]);
    expect(v.active.map((r) => [r.studentName, r.targetClassName, r.targetMonth])).toEqual([["Bình", "G3.2", "2026-12"]]);
    expect(v.completed.map((r) => r.studentName)).toEqual(["Chi"]);
  });

  it("pending across all months skips deleted months", () => {
    expect(pendingRows(st).map((r) => r.studentName)).toEqual(["Dũng", "An"]);
    const noted = { ...st, students: { ...st.students, s1: { ...st.students!.s1!, studyNote: "Yếu phần nghe" } } };
    expect(pendingRows(noted).map((r) => [r.studentName, r.studyNote || ""])).toEqual([["Dũng", ""], ["An", "Yếu phần nghe"]]);
    expect(pendingRows({ ...st, deletedMonths: ["2026-10"] }).map((r) => r.studentName)).toEqual(["An"]);
    expect(monthView({ ...st, deletedMonths: ["2026-11"] }, "2026-11").pending).toEqual([]);
  });

  it("students deleted from the system are hidden, like the old app", () => {
    const { s1, ...rest } = st.students!;
    expect(pendingRows({ ...st, students: rest }).map((r) => r.studentName)).toEqual(["Dũng"]);
  });

  it("helpers", () => {
    expect(absenceMonth({ id: "x", studentId: "s", sourceClassId: "c", createdAt: "2026-09-03T00:00:00Z" })).toBe("2026-09");
    expect(labelOfKey(k("c1", "2026-11-30"))).toBe("Thứ 2 30/11/2026 • 17:30 - 19:00");
    expect(matches("binh g3", "Bình", "G3.1")).toBe(true);
    expect(matches("chi", "Bình", "G3.1")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { draftFromTime, draftSignature, firstDateOn, groupByGrade, isTutoringClass, scheduleError, scheduleLabel, sortByGrade, suggestPromotedName } from "@/features/classes/derive";

describe("classes derive", () => {
  it("sorts and groups like the old app (K first, then grade, then class number)", () => {
    const rows = ["G3.2", "GK (2021)", "G10.1", "G3.10", "Diệu Anh 1-1", "G3.1"].map((name) => ({ name }));
    expect(sortByGrade(rows).map((r) => r.name)).toEqual(["GK (2021)", "G3.1", "G3.2", "G3.10", "G10.1", "Diệu Anh 1-1"]);
    expect(groupByGrade(rows).map((g) => [g.grade, g.items.length])).toEqual([["Khối K", 1], ["Khối 3", 3], ["Khối 10", 1], ["Khối khác", 1]]);
  });
  it("labels schedules grouped by time", () => {
    expect(scheduleLabel("17h30 - 19h00 Mon; 17h30 - 19h00 Thu")).toBe("Thứ 2, Thứ 5 · 17:30–19:00");
    expect(scheduleLabel("09h00 - 10h30 Sun; 17h00 - 18h30 Wed")).toBe("Chủ nhật · 09:00–10:30; Thứ 4 · 17:00–18:30");
    expect(scheduleLabel("")).toBe("Chưa có lịch");
  });
  it("promoted class name", () => {
    expect(suggestPromotedName("G3.2")).toBe("G4.2");
    expect(suggestPromotedName("GK (2021)")).toBe("G1.1");
    expect(suggestPromotedName("Jack 1-1")).toBe("Jack 1-1 - New");
  });
  it("schedule validation and helpers", () => {
    expect(scheduleError([])).toMatch(/ít nhất/);
    expect(scheduleError([{ day: "Mon", start: "19:00", end: "17:30" }])).toMatch(/nhỏ hơn/);
    expect(scheduleError([{ day: "Mon", start: "17:30", end: "19:00" }, { day: "Mon", start: "17:30", end: "19:00" }])).toMatch(/trùng/);
    expect(scheduleError([{ day: "Mon", start: "17:30", end: "19:00" }, { day: "Thu", start: "17:30", end: "19:00" }])).toBe("");
    expect(draftSignature(draftFromTime("17h30 - 19h00 Thu; 17h30 - 19h00 Mon"))).toBe("Mon|17:30-19:00;Thu|17:30-19:00");
    expect(firstDateOn(["Thu", "Mon"], "2026-12-08")).toBe("2026-12-10");
    expect(isTutoringClass({ name: "x", note: "__tutoring_session__" } as any)).toBe(true);
  });
});

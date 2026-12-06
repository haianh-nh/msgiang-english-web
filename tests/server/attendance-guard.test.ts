import { describe, expect, it } from "vitest";
import { checkRoster, checkSessionKey, makeupStudentsInRequest } from "@/lib/server/attendance-guard";

const body = { date: "2026-12-06", day: "Sun", start: "09:00", end: "10:30" };
const key = "c1|2026-12-06|Sun|09:00-10:30";

describe("checkSessionKey", () => {
  it("accepts a consistent key", () => expect(checkSessionKey(body, key, "c1")).toBeNull());
  it("accepts HH:MM:SS times in the body", () => expect(checkSessionKey({ ...body, start: "09:00:00", end: "10:30:00" }, key, "c1")).toBeNull());
  it("rejects a key for another date (window bypass)", () => expect(checkSessionKey(body, "c1|2026-11-29|Sun|09:00-10:30", "c1")).toMatch(/không khớp/));
  it("rejects another class", () => expect(checkSessionKey(body, key, "c2")).toMatch(/không khớp/));
  it("rejects a weekday that does not match the date", () => expect(checkSessionKey({ ...body, day: "Mon" }, "c1|2026-12-06|Mon|09:00-10:30", "c1")).toMatch(/không khớp/));
  it("rejects other times", () => expect(checkSessionKey({ ...body, start: "08:00" }, key, "c1")).toMatch(/không khớp/));
  it("rejects malformed keys", () => expect(checkSessionKey(body, "c1|x", "c1")).toMatch(/không hợp lệ/));
});

describe("checkRoster", () => {
  const src = { enrolled: new Set(["s1"]), planned: new Set(["m1"]), existing: new Set(["old"]) };
  it("accepts enrolled, planned and already-stored students", () => {
    expect(checkRoster([{ student_id: "s1", row_type: "official" }, { student_id: "m1", row_type: "makeup" }, { student_id: "old", row_type: "official" }], src, new Set())).toBeNull();
  });
  it("rejects an official row for a student of another class", () => {
    expect(checkRoster([{ student_id: "x", row_type: "official" }], src, new Set())).toMatch(/không thuộc lớp/);
  });
  it("rejects a makeup row without a plan, unless added in the request", () => {
    expect(checkRoster([{ student_id: "x", row_type: "makeup" }], src, new Set())).toMatch(/học bù/);
    expect(checkRoster([{ student_id: "x", row_type: "makeup" }], src, makeupStudentsInRequest({ manualMakeups: [{ student: { id: "x" } }] }))).toBeNull();
  });
  it("rejects unknown row types", () => expect(checkRoster([{ student_id: "s1", row_type: "boss" }], src, new Set())).toMatch(/không hợp lệ/));
});

import { checkMakeupSlot, dayKeyOf } from "@/lib/server/attendance-guard";
describe("checkMakeupSlot", () => {
  it("computes the weekday on the server", () => {
    expect(checkMakeupSlot({ date: "2026-12-13", start: "17:30", end: "19:00", day: "Mon" })).toEqual({ date: "2026-12-13", day: "Sun", start: "17:30", end: "19:00" });
    expect(dayKeyOf("2026-12-07")).toBe("Mon");
  });
  it("rejects bad dates and reversed times", () => {
    expect(checkMakeupSlot({ date: "13/12", start: "17:30", end: "19:00" })).toEqual({ error: expect.stringMatching(/Ngày/) });
    expect(checkMakeupSlot({ date: "2026-12-13", start: "19:00", end: "17:30" })).toEqual({ error: expect.stringMatching(/Giờ/) });
  });
});

// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => ({}) }));
import { describeDateConflicts, overlaps, weekdayOf } from "@/lib/server/conflicts";

describe("time clashes", () => {
  it("back-to-back lessons do not clash; overlapping ones do", () => {
    expect(overlaps({ start: "17:00", end: "18:30" }, { start: "18:30", end: "20:00" })).toBe(false);
    expect(overlaps({ start: "17:00", end: "18:30" }, { start: "18:00", end: "19:00" })).toBe(true);
    expect(overlaps({ start: "17:00", end: "18:30" }, { start: "16:00", end: "20:00" })).toBe(true);
  });
  it("weekday does not depend on the server time zone", () => {
    expect(weekdayOf("2026-12-07")).toBe(1);
    expect(weekdayOf("2026-12-13")).toBe(0);
  });
  it("describes teacher clashes, leaving out the class being moved", () => {
    const busy = [
      { classId: "k1", className: "G3.1", date: "2026-12-08", start: "17:30", end: "19:00", who: "Cô Lan" },
      { classId: "k2", className: "G5.2", date: "2026-12-08", start: "19:00", end: "20:30", who: "Cô Lan" },
    ];
    expect(describeDateConflicts(busy, "18:00", "19:30")).toEqual(["Cô Lan đang dạy G3.1 · 08/12 17:30–19:00", "Cô Lan đang dạy G5.2 · 08/12 19:00–20:30"]);
    expect(describeDateConflicts(busy, "18:00", "19:30", "k1")).toEqual(["Cô Lan đang dạy G5.2 · 08/12 19:00–20:30"]);
    expect(describeDateConflicts(busy, "20:30", "21:00")).toEqual([]);
  });
});

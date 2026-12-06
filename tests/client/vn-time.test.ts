import { describe, expect, it } from "vitest";
import { vnDateLabel, vnMonth, vnToday, vnWeekday, weekdayOf } from "@/lib/client/vn-time";

describe("Vietnam time", () => {
  it("23:59 VN is still the same day", () => expect(vnToday(new Date("2026-12-06T16:59:00Z"))).toBe("2026-12-06"));
  it("00:00 VN is the next day", () => expect(vnToday(new Date("2026-12-06T17:00:00Z"))).toBe("2026-12-07"));
  it("Sunday is 7", () => expect(vnWeekday(new Date("2026-12-06T05:00:00Z"))).toBe(7));
  it("Monday is 1", () => expect(vnWeekday(new Date("2026-12-06T17:30:00Z"))).toBe(1));
  it("month", () => expect(vnMonth(new Date("2026-11-30T18:00:00Z"))).toBe("2026-12"));
  it("weekdayOf a date string", () => expect(weekdayOf("2026-12-07")).toBe(1));
  it("label", () => expect(vnDateLabel("2026-12-06")).toBe("Chủ nhật, 06/12/2026"));
});

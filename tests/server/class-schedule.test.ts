// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => ({}) }));
import { scheduleOverlapError } from "@/lib/classes";

const row = (day: number, start: string, end: string) => ({ day_of_week: day, start_time: start, end_time: end });

describe("scheduleOverlapError", () => {
  it("accepts separate days and back-to-back lessons", () => {
    expect(scheduleOverlapError([row(1, "17:00", "18:30"), row(3, "17:00", "18:30")])).toBe("");
    expect(scheduleOverlapError([row(1, "17:00", "18:30"), row(1, "18:30", "20:00")])).toBe("");
  });
  it("rejects the same slot twice and overlapping lessons on one day", () => {
    expect(scheduleOverlapError([row(1, "17:00", "18:30"), row(1, "17:00", "18:30")])).toMatch(/chồng giờ/);
    expect(scheduleOverlapError([row(1, "17:00", "18:30"), row(1, "18:00:00", "19:30:00")])).toMatch(/chồng giờ/);
  });
  it("rejects a lesson that ends before it starts", () => {
    expect(scheduleOverlapError([row(2, "19:00", "18:00")])).toMatch(/nhỏ hơn/);
  });
});

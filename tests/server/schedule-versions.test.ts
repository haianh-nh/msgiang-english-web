import { describe, expect, it } from "vitest";
import { latestVersion, rowsOn, versionsOf } from "@/lib/schedule-versions";
import { timeOn, upcomingVersion, latestTime } from "@/features/schedule/sessions";
import { buildWeekSessions } from "@/features/schedule/week";

const rows = [
  { day_of_week: 1, start_time: "17:00", end_time: "18:30", effective_from: null },
  { day_of_week: 3, start_time: "17:00", end_time: "18:30", effective_from: null },
  { day_of_week: 2, start_time: "18:00", end_time: "19:30", effective_from: "2026-12-10" },
  { day_of_week: 4, start_time: "18:00", end_time: "19:30", effective_from: "2026-12-10" },
];

describe("schedule versions", () => {
  it("groups rows by start date, oldest first", () => {
    expect(versionsOf(rows).map((v) => [v.from, v.rows.length])).toEqual([["", 2], ["2026-12-10", 2]]);
    expect(latestVersion(rows)!.from).toBe("2026-12-10");
  });
  it("each date follows the version in force that day", () => {
    expect(rowsOn(rows, "2026-12-09").map((r) => r.day_of_week)).toEqual([1, 3]);
    expect(rowsOn(rows, "2026-12-10").map((r) => r.day_of_week)).toEqual([2, 4]);
    expect(rowsOn([], "2026-12-10")).toEqual([]);
  });
  it("browser helpers: text on a date, upcoming and newest version", () => {
    const c = { time: "17h00 - 18h30 Mon; Wed", scheduleVersions: [{ from: "", time: "17h00 - 18h30 Mon; Wed" }, { from: "2026-12-10", time: "18h00 - 19h30 Tue; Thu" }] };
    expect(timeOn(c, "2026-12-08")).toBe("17h00 - 18h30 Mon; Wed");
    expect(timeOn(c, "2026-12-11")).toBe("18h00 - 19h30 Tue; Thu");
    expect(upcomingVersion(c, "2026-12-07")?.from).toBe("2026-12-10");
    expect(upcomingVersion(c, "2026-12-10")).toBeNull();
    expect(latestTime(c)).toBe("18h00 - 19h30 Tue; Thu");
    expect(timeOn({ time: "x" }, "2026-01-01")).toBe("x");
  });
  it("the week view switches schedule on the change date, not before", () => {
    const cls = { id: "k1", name: "G3.1", status: "active", startDate: "2026-06-01", time: "17h00 - 18h30 Mon; Wed",
      scheduleVersions: [{ from: "", time: "17h00 - 18h30 Mon; Wed" }, { from: "2026-12-10", time: "18h00 - 19h30 Tue; Thu" }] };
    const user = { id: "u", name: "A", phone: "", email: "", roles: ["admin"], status: "active", mustChangePassword: false } as any;
    const week = buildWeekSessions({ classes: [cls], teachers: [], schedule: {} as any, user, weekStart: "2026-12-07" });
    expect(week.map((x) => `${x.date} ${x.start}`)).toEqual(["2026-12-07 17:00", "2026-12-09 17:00", "2026-12-10 18:00"]);
  });
});

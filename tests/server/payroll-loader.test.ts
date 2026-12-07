// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type Call } from "../helpers/fake-supabase";

let answer: (c: Call) => any = () => ({ data: [] });
let fake = fakeSupabase((c) => answer(c));
let user: any = { id: "admin", roles: ["admin"] };
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => fake.client }));
vi.mock("@/lib/settings", () => ({ getSettings: async () => ({ late_attendance_penalty: 0, late_penalty_from: "2026-12-08" }) }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ user }) }));
import { lessonsOfMonth } from "@/lib/server/payroll";
import { GET } from "@/app/api/payroll/route";

const classes = [
  { id: "c1", name: "G3.1", status: "active", note: null, start_date: "2026-06-01", end_date: null, teacher_id: "t1", assistant_teacher_id: "t2",
    official_class_schedules: [
      { day_of_week: 1, start_time: "17:00:00", end_time: "18:30:00", effective_from: null },
      { day_of_week: 3, start_time: "17:00:00", end_time: "18:30:00", effective_from: "2026-11-16" },
    ] },
  { id: "k1", name: "Học kèm", status: "active", note: "__tutoring_session__", teacher_id: "t1", assistant_teacher_id: null, official_class_schedules: [] },
];
function world() {
  answer = (c) => {
    switch (c.table) {
      case "official_classes": return { data: classes };
      case "official_class_makeup_sessions": return { data: [{ class_id: "k1", makeup_date: "2026-11-21", start_time: "09:00:00", end_time: "09:30:00", teacher_id: "t3", status: "scheduled", source_session_key: "tutoring:x" }] };
      case "official_session_cancellations": return { data: [{ session_key: "c1|2026-11-18|Wed|17:00-18:30", absence_type: "teacher" }] };
      case "official_attendance_sessions": return { data: [{ session_key: "c1|2026-11-02|Mon|17:00-18:30", saved: true, first_saved_at: "2026-11-02T11:00:00Z" }] };
      case "official_session_substitutions": return { data: [{ session_key: "c1|2026-11-25|Wed|17:00-18:30", role: "teacher", substitute_teacher_id: "t3" }] };
      case "official_users": return { data: [{ id: "u1", name: "Lan", roles: ["teacher"] }, { id: "u3", name: "Dung", roles: ["teacher"] }, { id: "u9", name: "Hoa", roles: ["receptionist"] }, { id: "ua", name: "Admin", roles: ["admin"] }] };
      case "official_teachers": return { data: [{ id: "t1", user_id: "u1", name: "Lan" }, { id: "t3", user_id: "u3", name: "Dung" }, { id: "ta", user_id: "ua", name: "Admin" }, { id: "t2", user_id: null, name: "Nam" }] };
      default: return { data: [] };
    }
  };
}

describe("payroll loader", () => {
  beforeEach(() => { fake = fakeSupabase((c) => answer(c)); world(); user = { id: "admin", roles: ["admin"] }; });

  it("builds November lessons from the schedule version of each day, plus học kèm", async () => {
    const ls = await lessonsOfMonth("2026-11");
    const regular = ls.filter((l) => l.kind === "regular");
    // Mondays until 15/11 (2, 9); from 16/11 the schedule is Wednesday only (18, 25)
    expect(regular.map((l) => l.date)).toEqual(["2026-11-02", "2026-11-09", "2026-11-18", "2026-11-25"]);
    expect(regular[0]).toMatchObject({ teacherId: "t1", taId: "t2", attended: true, firstSavedAt: "2026-11-02T11:00:00Z" });
    expect(regular[2].cancelled).toBe("teacher");
    expect(regular[3].sub).toEqual({ teacher: "t3" });
    expect(ls.find((l) => l.kind === "tutoring")).toMatchObject({ key: "k1|2026-11-21|Sat|09:00-09:30", teacherId: "t3", className: "Học kèm" });
  });

  it("a lesson with saved attendance counts even when today's schedule no longer has that slot", async () => {
    const prev = answer;
    answer = (c) => (c.table === "official_attendance_sessions"
      ? { data: [{ session_key: "c1|2026-11-08|Sun|15:30-17:00", saved: true, first_saved_at: "2026-11-08T10:00:00Z" }, { session_key: "gone|2026-11-08|Sun|15:30-17:00", saved: true }, { session_key: "c1|2026-11-01|Sun|09:00-10:00", saved: false }] }
      : prev(c));
    const ls = await lessonsOfMonth("2026-11");
    const extra = ls.filter((l) => l.date === "2026-11-08");
    expect(extra).toHaveLength(1);
    expect(extra[0]).toMatchObject({ key: "c1|2026-11-08|Sun|15:30-17:00", kind: "regular", teacherId: "t1", taId: "t2", attended: true, start: "15:30", end: "17:00" });
    expect(ls.some((l) => l.date === "2026-11-01")).toBe(false);
  });

  it("Admin gets everyone (no Admin row) and accounts without a card", async () => {
    const res = await GET({ nextUrl: new URL("http://x/api/payroll?month=2026-11") } as any);
    const body = await res.json();
    expect(body.rows.map((r: any) => r.name)).toEqual(["Dung", "Lan", "Nam"]);
    expect(body.noCard).toEqual([{ userId: "u9", name: "Hoa" }]);
  });

  it("a closed month is read from its snapshot, not recomputed", async () => {
    const snap = { teacherId: "t1", total: 1234, items: [], unattended: [], missingRate: false };
    answer = ((prev) => (c: Call) => (c.table === "official_payrolls" ? { data: [{ teacher_id: "t1", month: "2026-11", status: "paid", snapshot: snap, closed_at: "x", paid_at: "2026-12-10T03:00:00Z" }] } : prev(c)))(answer);
    const body = await (await GET({ nextUrl: new URL("http://x/api/payroll?month=2026-11") } as any)).json();
    const lan = body.rows.find((r: any) => r.teacherId === "t1");
    expect(lan).toMatchObject({ status: "paid", line: snap, paidAt: "2026-12-10T03:00:00Z" });
  });

  it("staff only get their own row; months before 11/2026 become 11/2026", async () => {
    user = { id: "u3", roles: ["teacher"] };
    answer = ((prev) => (c: Call) => (c.table === "official_teachers" && c.filters.some(([, k]) => k === "user_id") ? { data: { id: "t3" } } : prev(c)))(answer);
    const body = await (await GET({ nextUrl: new URL("http://x/api/payroll?month=2026-09") } as any)).json();
    expect(body.month).toBe("2026-11");
    expect(body.rows.map((r: any) => r.teacherId)).toEqual(["t3"]);
    expect(body.noCard).toBeUndefined();
  });
});

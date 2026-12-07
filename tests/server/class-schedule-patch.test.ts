// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; op: string; filters: [string, string, unknown][]; payload?: unknown };
let calls: Call[] = [];
let answer: (c: Call) => { data?: unknown; error?: unknown; count?: number } = () => ({ data: [] });

function builder(table: string) {
  const call: Call = { table, op: "select", filters: [] };
  const b: any = {
    select: () => b, order: () => b, limit: () => b, single: () => b, maybeSingle: () => b,
    insert: (p: unknown) => { call.op = "insert"; call.payload = p; return b; },
    update: (p: unknown) => { call.op = "update"; call.payload = p; return b; },
    delete: () => { call.op = "delete"; return b; },
  };
  for (const f of ["eq", "neq", "gte", "lte", "in", "ilike", "or", "like", "not"]) b[f] = (k: string, v: unknown) => { call.filters.push([f, k, v]); return b; };
  b.then = (res: any, rej: any) => { calls.push(call); return Promise.resolve(answer(call)).then(res, rej); };
  return b;
}
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => ({ from: builder }) }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ user: { id: "me", roles: ["admin"] } }), canManage: () => true, canTuition: () => true,
}));
vi.mock("@/lib/password", () => ({ verifyPassword: async () => true }));
import { PATCH } from "@/app/api/classes/[id]/route";

const OLD = [
  { id: "r1", day_of_week: 1, start_time: "17:00:00", end_time: "18:30:00", sort_order: 0, effective_from: null },
  { id: "r2", day_of_week: 3, start_time: "17:00:00", end_time: "18:30:00", sort_order: 1, effective_from: null },
];
function world(opts: { lastAttendance?: string; cancel?: string } = {}) {
  answer = (c) => {
    if (c.table === "official_classes" && c.op === "select") {
      const isCurrent = c.filters.some(([f, k]) => f === "eq" && k === "id");
      return { data: isCurrent ? { id: "k1", name: "G3.1", status: "active", teacher_id: null, assistant_teacher_id: null, start_date: "2026-06-01", official_class_schedules: OLD } : [] };
    }
    if (c.table === "official_class_schedules" && c.op === "select") return { data: OLD };
    if (c.table === "official_attendance_sessions") return { data: opts.lastAttendance ? [{ session_date: opts.lastAttendance }] : [] };
    if (c.table === "official_session_cancellations") return { data: opts.cancel ? [{ session_date: opts.cancel }] : [] };
    return { data: [] };
  };
}
const patch = (body: unknown) => PATCH(new Request("http://x/api/classes/k1", { method: "PATCH", body: JSON.stringify(body) }) as any, { params: Promise.resolve({ id: "k1" }) });
const NEW = [{ day: "Tue", start: "18:00", end: "19:30" }, { day: "Thu", start: "18:00", end: "19:30" }];

describe("PATCH class schedule with an effective date", () => {
  beforeEach(() => { calls = []; });

  it("keeps the old rows and adds the new version from that date", async () => {
    world();
    const res = await patch({ schedules: NEW, scheduleEffectiveFrom: "2026-12-14" });
    expect(res.status).toBe(200);
    const del = calls.find((c) => c.table === "official_class_schedules" && c.op === "delete")!;
    expect(del.filters).toContainEqual(["gte", "effective_from", "2026-12-14"]);
    const ins = calls.find((c) => c.table === "official_class_schedules" && c.op === "insert")!;
    expect((ins.payload as any[]).map((r) => [r.day_of_week, r.effective_from])).toEqual([[2, "2026-12-14"], [4, "2026-12-14"]]);
  });

  it("refuses a date before lessons already taken under the old schedule", async () => {
    world({ lastAttendance: "2026-12-16" });
    const res = await patch({ schedules: NEW, scheduleEffectiveFrom: "2026-12-14" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatch(/16\/12\/2026.*17\/12\/2026/);
    expect(calls.some((c) => c.table === "official_class_schedules" && c.op !== "select")).toBe(false);
  });

  it("refuses while an old-schedule lesson after that date is cancelled", async () => {
    world({ cancel: "2026-12-15" });
    expect((await patch({ schedules: NEW, scheduleEffectiveFrom: "2026-12-14" })).status).toBe(409);
  });

  it("from the class start, or without a date, replaces the whole schedule", async () => {
    world();
    await patch({ schedules: NEW, scheduleEffectiveFrom: "2026-06-01" });
    const del = calls.find((c) => c.table === "official_class_schedules" && c.op === "delete")!;
    expect(del.filters.some(([f]) => f === "gte")).toBe(false);
    const ins = calls.find((c) => c.table === "official_class_schedules" && c.op === "insert")!;
    expect((ins.payload as any[]).every((r) => r.effective_from === null)).toBe(true);
  });

  it("an unchanged schedule is not rewritten (versions survive a name edit)", async () => {
    world();
    await patch({ name: "G3.1", schedules: [{ day: "Mon", start: "17:00", end: "18:30" }, { day: "Wed", start: "17:00", end: "18:30" }] });
    expect(calls.some((c) => c.table === "official_class_schedules" && (c.op === "delete" || c.op === "insert"))).toBe(false);
  });
});

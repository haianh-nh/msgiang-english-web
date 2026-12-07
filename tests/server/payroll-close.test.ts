// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type Call } from "../helpers/fake-supabase";

let answer: (c: Call) => any = () => ({ data: null });
let fake = fakeSupabase((c) => answer(c));
let user: any = { id: "admin", roles: ["admin"] };
let row: any;
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => fake.client }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ user }) }));
vi.mock("@/lib/server/payroll", () => ({ payrollMonth: async () => (row ? [row] : []) }));
import { POST as close, DELETE as reopen } from "@/app/api/payroll/close/route";
import { POST as paid } from "@/app/api/payroll/paid/route";
import { POST as adjust } from "@/app/api/payroll/adjustments/route";

const req = (b: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(b) }) as any;
const line = (o = {}) => ({ teacherId: "t1", total: 4500000, missingRate: false, unattended: [], items: [], ...o });

describe("closing and paying", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-07T10:00:00+07:00"), toFake: ["Date"] });
    fake = fakeSupabase((c) => answer(c));
    user = { id: "admin", roles: ["admin"] };
    row = { teacherId: "t1", name: "Lan", status: "open", line: line() };
    answer = () => ({ data: null });
  });

  it("stores the computed month as a snapshot", async () => {
    const res = await close(req({ teacherId: "t1", month: "2026-11" }));
    expect(res.status).toBe(200);
    expect(fake.calls.find((c) => c.op === "insert")!.payload).toMatchObject({ teacher_id: "t1", month: "2026-11", status: "closed", total: 4500000, snapshot: row.line });
  });
  it("refuses while lessons are unattended, the rate is missing, or the month is not over", async () => {
    row.line = line({ unattended: ["k1", "k2"] });
    expect((await (await close(req({ teacherId: "t1", month: "2026-11" }))).json()).error).toMatch(/2 buổi chưa điểm danh/);
    row.line = line({ missingRate: true });
    expect((await close(req({ teacherId: "t1", month: "2026-11" }))).status).toBe(409);
    row.line = line();
    expect((await (await close(req({ teacherId: "t1", month: "2026-12" }))).json()).error).toMatch(/chưa kết thúc/);
    expect(fake.calls.some((c) => c.op === "insert")).toBe(false);
  });
  it("paid needs a closed month; reopening a paid month is refused", async () => {
    expect((await paid(req({ teacherId: "t1", month: "2026-11" }))).status).toBe(409);
    answer = (c) => (c.table === "official_payrolls" ? { data: { status: "closed" } } : { data: null });
    expect((await paid(req({ teacherId: "t1", month: "2026-11" }))).status).toBe(200);
    expect(fake.calls.find((c) => c.op === "update")!.payload).toMatchObject({ status: "paid" });
    answer = (c) => (c.table === "official_payrolls" ? { data: { status: "paid" } } : { data: null });
    expect((await reopen(new Request("http://x", { method: "DELETE", body: JSON.stringify({ teacherId: "t1", month: "2026-11" }) }) as any)).status).toBe(409);
  });
  it("adjustments are refused on a closed month; everything is Admin only", async () => {
    answer = (c) => (c.table === "official_payrolls" ? { data: { month: "2026-11" } } : { data: null });
    expect((await adjust(req({ teacherId: "t1", month: "2026-11", amount: 100000, note: "Thưởng" }))).status).toBe(409);
    user = { id: "u", roles: ["teacher", "manager"] };
    for (const r of [await close(req({ teacherId: "t1", month: "2026-11" })), await paid(req({ teacherId: "t1", month: "2026-11" })), await adjust(req({ teacherId: "t1", month: "2026-11", amount: 1, note: "x" }))]) expect(r.status).toBe(403);
  });
});

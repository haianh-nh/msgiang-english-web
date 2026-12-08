// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type Call } from "../helpers/fake-supabase";

let answer: (c: Call) => any = () => ({ data: [] });
let fake = fakeSupabase((c) => answer(c));
let user: any = { id: "admin", roles: ["admin"] };
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => fake.client }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ user }) }));
import { DELETE, PATCH } from "@/app/api/reimbursements/[id]/route";
import { GET, POST } from "@/app/api/reimbursements/route";
import { has } from "../helpers/fake-supabase";

const ctx = { params: Promise.resolve({ id: "r1" }) };
const patch = (b: unknown) => PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify(b) }) as any, ctx);
function world(closed: string[], status = "pending") {
  answer = (c) => {
    if (c.table === "official_reimbursements" && c.op === "select") return { data: { id: "r1", teacher_id: "t1", status } };
    if (c.table === "official_payrolls") return { data: closed.map((m) => ({ month: m })) };
    if (c.table === "official_teachers") return { data: { id: "t1" } };
    return { data: null };
  };
}
const update = () => fake.calls.find((c) => c.table === "official_reimbursements" && c.op === "update")?.payload as any;

describe("reimbursements", () => {
  beforeEach(() => { fake = fakeSupabase((c) => answer(c)); user = { id: "admin", roles: ["admin"] }; });

  it("approval goes into 11/2026 while it is open", async () => {
    world([]);
    expect(await (await patch({ action: "approve" })).json()).toMatchObject({ payrollMonth: "2026-11" });
    expect(update()).toMatchObject({ status: "approved", payroll_month: "2026-11" });
  });
  it("…and into the next open month once earlier ones are closed", async () => {
    world(["2026-11", "2026-12"]);
    await patch({ action: "approve" });
    expect(update().payroll_month).toBe("2027-01");
  });
  it("rejecting needs a reason; decided items cannot be decided again", async () => {
    world([]);
    expect((await patch({ action: "reject" })).status).toBe(400);
    await patch({ action: "reject", reason: "Không có hóa đơn đỏ" });
    expect(update()).toMatchObject({ status: "rejected", reject_reason: "Không có hóa đơn đỏ" });
    fake = fakeSupabase((c) => answer(c));
    world([], "approved");
    expect((await patch({ action: "approve" })).status).toBe(409);
  });
  it("Admin: a count of pending requests for the badge, and the full history on request", async () => {
    answer = (c) => (c.table === "official_reimbursements" ? { data: [], count: 3 } : { data: null });
    const n = await (await GET({ nextUrl: new URL("http://x/api/reimbursements?view=count") } as any)).json();
    expect(n).toMatchObject({ pending: 3 });
    expect(has(fake.calls[0], "eq", "status", "pending")).toBe(true);
    fake = fakeSupabase((c) => answer(c));
    await GET({ nextUrl: new URL("http://x/api/reimbursements?status=all") } as any);
    expect(has(fake.calls[0], "eq", "status")).toBe(false);
    user = { id: "u1", roles: ["teacher"] };
    expect(await (await GET({ nextUrl: new URL("http://x/api/reimbursements?view=count") } as any)).json()).toMatchObject({ pending: 0 });
  });

  it("only Admin approves", async () => {
    user = { id: "u1", roles: ["teacher", "manager"] };
    world([]);
    expect((await patch({ action: "approve" })).status).toBe(403);
  });
  it("staff submit only with their own receipt path; Admin cannot submit", async () => {
    user = { id: "u1", roles: ["teacher"] };
    world([]);
    const post = (b: unknown) => POST(new Request("http://x", { method: "POST", body: JSON.stringify(b) }) as any);
    expect((await post({ amount: 230000, purpose: "Giấy in", purchaseDate: "2026-12-05", receiptPath: "receipts/t2/1.jpg" })).status).toBe(400);
    expect((await post({ amount: 230000, purpose: "Giấy in", purchaseDate: "2026-12-05", receiptPath: "receipts/t1/1.jpg" })).status).toBe(200);
    expect(fake.calls.find((c) => c.op === "insert")!.payload).toMatchObject({ teacher_id: "t1", amount: 230000, purpose: "Giấy in" });
    user = { id: "a", roles: ["admin"] };
    expect((await post({ amount: 1, purpose: "x", purchaseDate: "2026-12-05", receiptPath: "receipts/t1/1.jpg" })).status).toBe(400);
  });
  it("staff see only the requests of the month they are viewing", async () => {
    user = { id: "u1", roles: ["teacher"] };
    const rows = [
      { id: "a", teacher_id: "t1", status: "approved", payroll_month: "2026-11", created_at: "2026-12-01T01:00:00Z", amount: 1, purpose: "Nov" },
      { id: "b", teacher_id: "t1", status: "approved", payroll_month: "2026-12", created_at: "2026-12-02T01:00:00Z", amount: 1, purpose: "Dec" },
      { id: "c", teacher_id: "t1", status: "pending", payroll_month: null, created_at: "2026-12-03T01:00:00Z", amount: 1, purpose: "Wait" },
    ];
    answer = (c) => c.table === "official_teachers" ? { data: { id: "t1" } }
      : c.table === "official_payrolls" ? { data: [] }
      : c.table === "official_reimbursements" ? { data: rows } : { data: null };
    const ids = async (m: string) => (await (await GET({ nextUrl: new URL(`http://x/api/reimbursements?month=${m}`) } as any)).json()).items.map((i: any) => i.id);
    expect(await ids("2026-11")).toEqual(["a", "c"]);
    expect(await ids("2026-12")).toEqual(["b"]);
  });

  it("an approved request in a closed month is marked locked", async () => {
    user = { id: "u1", roles: ["teacher"] };
    answer = (c) => c.table === "official_teachers" ? { data: { id: "t1" } }
      : c.table === "official_payrolls" ? { data: [{ month: "2026-11" }] }
      : c.table === "official_reimbursements" ? { data: [
        { id: "a", teacher_id: "t1", status: "approved", payroll_month: "2026-11", created_at: "2026-12-01T01:00:00Z", amount: 1, purpose: "x" },
        { id: "b", teacher_id: "t1", status: "approved", payroll_month: "2026-12", created_at: "2026-12-02T01:00:00Z", amount: 1, purpose: "y" },
      ] } : { data: null };
    const items = (await (await GET({ nextUrl: new URL("http://x/api/reimbursements") } as any)).json()).items;
    expect(items.map((i: any) => [i.id, i.locked])).toEqual([["a", true], ["b", false]]);
  });

  it("the receipt photo is optional", async () => {
    user = { id: "u1", roles: ["teacher"] };
    world([]);
    const res = await POST(new Request("http://x", { method: "POST", body: JSON.stringify({ amount: 50000, purpose: "Nước", purchaseDate: "2026-12-05" }) }) as any);
    expect(res.status).toBe(200);
    expect(fake.calls.find((c) => c.op === "insert")!.payload).toMatchObject({ receipt_path: null });
  });
  it("staff delete their own request in any status, except one in a payroll month already closed", async () => {
    user = { id: "u1", roles: ["teacher"] };
    const del = () => DELETE(new Request("http://x") as any, ctx);
    answer = (c) => (c.table === "official_teachers" ? { data: { id: "t1" } } : { data: { teacher_id: "t2", status: "pending" } });
    expect((await del()).status).toBe(404);
    fake = fakeSupabase((c) => answer(c));
    answer = (c) => c.table === "official_teachers" ? { data: { id: "t1" } }
      : c.table === "official_payrolls" ? { data: { month: "2026-11" } }
      : { data: { teacher_id: "t1", status: "approved", payroll_month: "2026-11" } };
    const closed = await del();
    expect(closed.status).toBe(409);
    expect((await closed.json()).error).toMatch(/đã chốt/);
    expect(fake.calls.some((c) => c.op === "delete")).toBe(false);
    for (const status of ["pending", "rejected", "approved"]) {
      fake = fakeSupabase((c) => answer(c));
      answer = (c) => c.table === "official_teachers" ? { data: { id: "t1" } }
        : c.table === "official_payrolls" ? { data: null }
        : { data: { teacher_id: "t1", status, payroll_month: status === "approved" ? "2026-11" : null, receipt_path: "receipts/t1/1.jpg" } };
      expect((await del()).status).toBe(200);
      expect(fake.calls.some((c) => c.op === "delete")).toBe(true);
    }
  });
});

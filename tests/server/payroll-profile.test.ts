// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, has, type Call } from "../helpers/fake-supabase";

let answer: (c: Call) => any = () => ({ data: [] });
let fake = fakeSupabase((c) => answer(c));
let user: any = { id: "admin", roles: ["admin"] };
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => fake.client }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ user }) }));
import { GET, PUT } from "@/app/api/payroll/profile/route";

const put = (b: unknown) => PUT(new Request("http://x", { method: "PUT", body: JSON.stringify(b) }) as any);
const NOW = new Date("2026-12-07T10:00:00+07:00");

describe("payroll profile", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    fake = fakeSupabase((c) => answer(c));
    user = { id: "admin", roles: ["admin"] };
    answer = () => ({ data: null });
  });

  it("only Admin may change pay or bank details", async () => {
    user = { id: "u1", roles: ["teacher", "manager"] };
    expect((await put({ teacherId: "t1", pay: { payType: "hourly", hourlyRate: 100000, from: "this" } })).status).toBe(403);
  });

  it("a person's first rate applies from the first payroll month (11/2026), whatever was picked", async () => {
    await put({ teacherId: "t1", pay: { payType: "fixed", baseSalary: 15000000, hourlyRate: 150000, from: "this" } });
    expect(fake.calls.find((c) => c.op === "upsert")!.payload).toMatchObject({ effective_month: "2026-11" });
  });

  it("stores the 1-1 and tutoring rates; left empty they are null (= regular-class rate)", async () => {
    await put({ teacherId: "t1", pay: { payType: "hourly", hourlyRate: 120000, oneOnOneRate: 200000, tutoringRate: "", from: "this" } });
    expect(fake.calls.find((c) => c.op === "upsert")!.payload).toMatchObject({ hourly_rate: 120000, one_on_one_rate: 200000, tutoring_rate: null });
    fake = fakeSupabase((c) => answer(c));
    expect((await put({ teacherId: "t1", pay: { payType: "hourly", hourlyRate: 120000, tutoringRate: -5, from: "this" } })).status).toBe(400);
  });

  it("'tháng trước' rewrites last month while it is still open", async () => {
    answer = (c) => (c.table === "official_staff_pay_rates" ? { data: [{ effective_month: "2026-11" }] } : { data: null });
    await put({ teacherId: "t1", pay: { payType: "hourly", hourlyRate: 130000, from: "prev" } });
    expect(fake.calls.find((c) => c.op === "upsert")!.payload).toMatchObject({ effective_month: "2026-11", hourly_rate: 130000 });
  });

  it("'từ tháng sau' writes next month's rate; 'từ tháng này' this month", async () => {
    answer = (c) => (c.table === "official_staff_pay_rates" ? { data: [{ effective_month: "2026-11" }] } : { data: null });
    await put({ teacherId: "t1", pay: { payType: "fixed", baseSalary: 8000000, hourlyRate: 120000, from: "next" } });
    expect(fake.calls.find((c) => c.op === "upsert")!.payload).toMatchObject({ teacher_id: "t1", pay_type: "fixed", base_salary: 8000000, hourly_rate: 120000, effective_month: "2027-01" });
    fake = fakeSupabase((c) => answer(c));
    await put({ teacherId: "t1", pay: { payType: "hourly", baseSalary: 999, hourlyRate: 100000, from: "this" } });
    expect(fake.calls.find((c) => c.op === "upsert")!.payload).toMatchObject({ effective_month: "2026-12", base_salary: 0 });
  });

  it("refuses a rate for a month already closed", async () => {
    answer = (c) => (c.table === "official_payrolls" ? { data: { month: "2026-12" } } : c.table === "official_staff_pay_rates" ? { data: [{ effective_month: "2026-11" }] } : { data: null });
    const res = await put({ teacherId: "t1", pay: { payType: "hourly", hourlyRate: 100000, from: "this" } });
    expect(res.status).toBe(409);
    expect(fake.calls.some((c) => c.op === "upsert")).toBe(false);
  });

  it("creates a staff card for an account that has none (Lễ tân)", async () => {
    answer = (c) => {
      if (c.table === "official_teachers" && c.op === "select") return { data: null };
      if (c.table === "official_users") return { data: { id: "u9", name: "Hoa", phone: "0909", roles: ["receptionist"], status: "active" } };
      if (c.table === "official_teachers" && c.op === "insert") return { data: { id: "t9" } };
      return { data: null };
    };
    const res = await put({ userId: "u9", bank: { bankName: "Vietcombank", accountNumber: "0123 456", accountName: "nguyen thi hoa" } });
    expect(await res.json()).toMatchObject({ teacherId: "t9" });
    expect(fake.calls.find((c) => c.table === "official_teachers" && c.op === "insert")!.payload).toMatchObject({ user_id: "u9", name: "Hoa" });
    expect(fake.calls.find((c) => c.table === "official_staff_bank")!.payload).toMatchObject({ account_number: "0123456", account_name: "NGUYEN THI HOA" });
  });

  it("rejects a QR path of another person", async () => {
    expect((await put({ teacherId: "t1", bank: { qrPath: "qr/t2/1.png" } })).status).toBe(400);
  });

  it("staff read only their own profile", async () => {
    user = { id: "u1", roles: ["teacher"] };
    answer = (c) => (c.table === "official_teachers" ? { data: { id: "t1" } } : { data: [] });
    const res = await GET({ nextUrl: new URL("http://x/api/payroll/profile?teacherId=t2") } as any);
    expect(res.status).toBe(403);
    const own = await GET({ nextUrl: new URL("http://x/api/payroll/profile") } as any);
    expect((await own.json()).teacherId).toBe("t1");
    expect(fake.calls.some((c) => c.table === "official_staff_pay_rates" && has(c, "eq", "teacher_id", "t1"))).toBe(true);
  });
});

// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type Call } from "../helpers/fake-supabase";

let answer: (c: Call) => any = () => ({ data: [] });
let fake = fakeSupabase((c) => answer(c));
let user: any = { id: "admin", roles: ["admin"] };
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => fake.client }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ user }), canManage: () => true, canAdmin: () => true, sanitizeUser: (u: any) => u }));
import { GET, PATCH } from "@/app/api/teachers/route";

const cards = [{ id: "t1", user_id: "u1", name: "Lan", phone: "0901", email: null, status: "active", note: null, official_users: { id: "u1", phone: "0901", roles: ["teacher"], status: "active" } }];
const users = [
  { id: "u1", name: "Lan", phone: "0901", email: null, roles: ["teacher"], status: "active", must_change_password: false },
  { id: "u0", name: "Admin hệ thống", phone: "admin", email: null, roles: ["admin"], status: "active", must_change_password: false },
  { id: "u9", name: "Diệp", phone: "0909", email: null, roles: ["receptionist"], status: "active", must_change_password: false },
];

describe("Nhân viên list", () => {
  beforeEach(() => { fake = fakeSupabase((c) => answer(c)); user = { id: "admin", roles: ["admin"] }; });

  it("lists every account, including those without a staff card, except the bare Admin login", async () => {
    answer = (c) => (c.table === "official_teachers" ? { data: cards } : c.table === "official_users" ? { data: users } : { data: [] });
    const body = await (await GET()).json();
    expect(body.teachers.map((t: any) => [t.name, t.id, t.userId])).toEqual([["Diệp", "", "u9"], ["Lan", "t1", "u1"]]);
    expect(body.teachers[0]).toMatchObject({ roles: ["receptionist"], phone: "0909" });
  });

  it("editing an account without a card gives it a card first", async () => {
    let created = false;
    answer = (c) => {
      if (c.table === "official_teachers" && c.op === "insert") { created = true; return { data: { id: "t9" } }; }
      if (c.table === "official_teachers" && c.op === "select") return { data: created ? { id: "t9", user_id: "u9", name: "Diệp", phone: "0909", status: "active" } : null };
      if (c.table === "official_users" && c.op === "select") return { data: { ...users[2], roles: ["receptionist"] } };
      return { data: null };
    };
    const res = await PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ userId: "u9", name: "Diệp", phone: "0909" }) }) as any);
    expect(res.status).toBe(200);
    expect(fake.calls.find((c) => c.table === "official_teachers" && c.op === "insert")!.payload).toMatchObject({ user_id: "u9", name: "Diệp" });
  });
});

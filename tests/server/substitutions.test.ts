// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, has, type Call } from "../helpers/fake-supabase";

let answer: (c: Call) => any = () => ({ data: [] });
let fake = fakeSupabase((c) => answer(c));
let roles = ["admin"];
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => fake.client }));
vi.mock("@/lib/auth", () => ({
  requireUser: async () => ({ user: { id: "me", roles } }),
  canManage: (u: any) => u.roles.some((r: string) => ["admin", "manager", "receptionist"].includes(r)),
}));
import { DELETE, POST } from "@/app/api/schedule/substitutions/route";

const KEY = "c1|2026-12-08|Tue|17:00-18:30";
function world(o: { cancelled?: boolean; otherSub?: string } = {}) {
  answer = (c) => {
    if (c.table === "official_classes" && c.filters.some(([f]) => f === "or")) return { data: [] }; // clash lookup: substitute is free
    if (c.table === "official_classes") return { data: { id: "c1", teacher_id: "t1", assistant_teacher_id: "t2", status: "active" } };
    if (c.table === "official_class_makeup_sessions") return { data: [] };
    if (c.table === "official_session_cancellations") return { data: o.cancelled ? [{ session_key: KEY }] : [] };
    if (c.table === "official_teachers") return { data: has(c, "eq", "id") ? { id: "t3", status: "active" } : [{ id: "t3", name: "Ms Dung" }] };
    if (c.table === "official_session_substitutions" && c.op === "select") return { data: o.otherSub ? { substitute_teacher_id: o.otherSub } : null };
    return { data: [] };
  };
}
const post = (b: unknown) => POST(new Request("http://x", { method: "POST", body: JSON.stringify(b) }) as any);

describe("POST /api/schedule/substitutions", () => {
  beforeEach(() => { fake = fakeSupabase((c) => answer(c)); roles = ["admin"]; world(); });

  it("records who covers which role, with the original person", async () => {
    const res = await post({ sessionKey: KEY, role: "teacher", substituteTeacherId: "t3" });
    expect(res.status).toBe(200);
    const up = fake.calls.find((c) => c.op === "upsert")!;
    expect(up.payload).toMatchObject({ session_key: KEY, role: "teacher", class_id: "c1", session_date: "2026-12-08", original_teacher_id: "t1", substitute_teacher_id: "t3" });
    expect(up.opts).toEqual({ onConflict: "session_key,role" });
  });
  it("teachers and TAs cannot set substitutions", async () => {
    roles = ["teacher"];
    expect((await post({ sessionKey: KEY, role: "teacher", substituteTeacherId: "t3" })).status).toBe(403);
  });
  it("refuses cancelled lessons, the same person, and one person in both roles", async () => {
    world({ cancelled: true });
    expect((await post({ sessionKey: KEY, role: "teacher", substituteTeacherId: "t3" })).status).toBe(400);
    world();
    expect((await (await post({ sessionKey: KEY, role: "teacher", substituteTeacherId: "t1" })).json()).error).toMatch(/không cần dạy thay/);
    expect((await (await post({ sessionKey: KEY, role: "teacher", substituteTeacherId: "t2" })).json()).error).toMatch(/vừa là giáo viên vừa là TA/);
    world({ otherSub: "t3" });
    expect((await post({ sessionKey: KEY, role: "teacher", substituteTeacherId: "t3" })).status).toBe(400);
  });
  it("DELETE removes one role", async () => {
    const res = await DELETE(new Request("http://x", { method: "DELETE", body: JSON.stringify({ sessionKey: KEY, role: "ta" }) }) as any);
    expect(res.status).toBe(200);
    const del = fake.calls.find((c) => c.op === "delete")!;
    expect(has(del, "eq", "session_key", KEY) && has(del, "eq", "role", "ta")).toBe(true);
  });
});

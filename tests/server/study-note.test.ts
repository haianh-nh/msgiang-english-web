// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type Call } from "../helpers/fake-supabase";

let answer: (c: Call) => any = () => ({ data: null });
let fake = fakeSupabase((c) => answer(c));
let user: any = { id: "u1", roles: ["teacher"] };
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => fake.client }));
vi.mock("@/lib/auth", async () => {
  const real: any = await vi.importActual("@/lib/auth");
  return { ...real, requireUser: async () => ({ user }) };
});
import { PATCH } from "@/app/api/students/[id]/study-note/route";

const call = (body: unknown) => PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify(body) }) as any, { params: Promise.resolve({ id: "s1" }) });
const world = (klass: any, card = { id: "t1" }) => {
  answer = (c) => c.table === "official_students" && c.op === "select" ? { data: { id: "s1", class_id: "c1" } }
    : c.table === "official_classes" ? { data: klass }
    : c.table === "official_teachers" ? { data: card }
    : c.op === "update" ? { data: { id: "s1", study_note: "Yếu phần đọc" } } : { data: null };
};

describe("Tình trạng học (study note)", () => {
  beforeEach(() => { fake = fakeSupabase((c) => answer(c)); user = { id: "u1", roles: ["teacher"] }; });

  it("the class's teacher or TA saves it, trimmed", async () => {
    world({ teacher_id: "t1", assistant_teacher_id: null });
    const res = await call({ studyNote: "  Yếu phần đọc " });
    expect(res.status).toBe(200);
    expect(fake.calls.find((c) => c.op === "update")!.payload).toMatchObject({ study_note: "Yếu phần đọc" });
    fake = fakeSupabase((c) => answer(c));
    world({ teacher_id: "t9", assistant_teacher_id: "t1" });
    expect((await call({ studyNote: "Học tốt" })).status).toBe(200);
  });

  it("a teacher of another class cannot; managers can for any class", async () => {
    world({ teacher_id: "t9", assistant_teacher_id: "t8" });
    expect((await call({ studyNote: "x" })).status).toBe(403);
    expect(fake.calls.some((c) => c.op === "update")).toBe(false);
    user = { id: "m", roles: ["receptionist"] };
    fake = fakeSupabase((c) => answer(c));
    expect((await call({ studyNote: "x" })).status).toBe(200);
  });

  it("empty clears it; over 80 characters is refused", async () => {
    world({ teacher_id: "t1" });
    await call({ studyNote: "" });
    expect(fake.calls.find((c) => c.op === "update")!.payload).toMatchObject({ study_note: null });
    expect((await call({ studyNote: "a".repeat(81) })).status).toBe(400);
  });
});

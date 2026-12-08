// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, type Call } from "../helpers/fake-supabase";

let answer: (c: Call) => any = () => ({ data: [] });
let fake = fakeSupabase((c) => answer(c));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => fake.client }));
vi.mock("@/lib/auth", () => ({
  requireAdmin: async () => ({ user: { id: "a", roles: ["admin"] } }),
  requireUser: async () => ({ user }),
  sanitizeSettingsForUser: (s: any, u: any) => (u.roles.includes("teacher") ? (({ tuition_bank_account: _a, tuition_bank_bin: _b, tuition_bank_holder: _c, ...rest }) => rest)(s) : s),
}));
let user: any = { id: "a", roles: ["admin"] };
import { GET, POST } from "@/app/api/settings/route";
import { clearSettingsCache } from "@/lib/settings";

const post = (key: string, value: string) => POST(new Request("http://x", { method: "POST", body: JSON.stringify({ key, value }) }) as any);

describe("tuition bank account in Settings", () => {
  beforeEach(() => { fake = fakeSupabase((c) => answer(c)); clearSettingsCache(); answer = () => ({ data: [] }); user = { id: "a", roles: ["admin"] }; });

  it("defaults to the center's Techcombank account", async () => {
    const s = (await (await GET()).json()).settings;
    expect(s).toMatchObject({ tuition_bank_bin: "970407", tuition_bank_account: "4246388338", tuition_bank_holder: "CAO HUONG GIANG" });
  });

  it("validates the bank, the account number and the holder name", async () => {
    expect((await post("tuition_bank_bin", "123")).status).toBe(400);
    expect((await post("tuition_bank_account", "12ab")).status).toBe(400);
    expect((await post("tuition_bank_holder", "Cao Hương Giang")).status).toBe(400);
    expect((await post("tuition_bank_bin", "970436")).status).toBe(200);
    expect((await post("tuition_bank_account", "0123456789")).status).toBe(200);
    expect((await post("tuition_bank_holder", "CAO HUONG GIANG")).status).toBe(200);
    expect(fake.calls.filter((c) => c.op === "upsert").map((c) => (c.payload as any).key)).toEqual(["tuition_bank_bin", "tuition_bank_account", "tuition_bank_holder"]);
  });
});

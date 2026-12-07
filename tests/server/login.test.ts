// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const logs: { entity_id: string }[] = [];
const user = { id: "u1", phone: "0911", password_hash: "h", status: "active", roles: ["teacher"] };
function q(table: string) {
  const f: Record<string, any> = {};
  let op = "select", eid = "";
  const api: any = {
    select: () => api, insert: (row: any) => { logs.push(row); return Promise.resolve({}); },
    delete: () => { op = "delete"; return api; },
    eq: (k: string, v: any) => { if (k === "entity_id") eid = v; f[k] = v; if (op === "delete" && k === "entity_id") { for (let i = logs.length - 1; i >= 0; i--) if (logs[i].entity_id === v) logs.splice(i, 1); return Promise.resolve({}); } return api; },
    gte: () => Promise.resolve({ count: logs.filter((l) => l.entity_id === eid).length }),
    in: () => api, limit: () => Promise.resolve({ data: table === "official_users" ? [user] : [], error: null }),
  };
  return api;
}
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => ({ from: q }) }));
vi.mock("@/lib/password", () => ({ verifyPassword: async (p: string) => p === "right" }));
vi.mock("@/lib/settings", () => ({ getSettings: async () => ({}) }));
vi.mock("@/lib/auth", () => ({
  createSessionResponse: async () => new Response(JSON.stringify({ ok: true })),
  sanitizeSettingsForUser: (s: any) => s, sanitizeUser: (u: any) => u,
}));
import { POST } from "@/app/api/auth/login/route";

const login = (password: string) => POST(new Request("http://x/api/auth/login", { method: "POST", body: JSON.stringify({ phone: "0911", password }) }) as any);

describe("login throttle", () => {
  beforeEach(() => { logs.length = 0; });
  it("locks the account after 5 wrong passwords, even for the right one", async () => {
    for (let i = 0; i < 5; i++) expect((await login("wrong")).status).toBe(401);
    expect((await login("right")).status).toBe(429);
  });
  it("a successful login clears earlier failures", async () => {
    for (let i = 0; i < 4; i++) await login("wrong");
    expect((await login("right")).status).toBe(200);
    expect(logs).toHaveLength(0);
  });
});

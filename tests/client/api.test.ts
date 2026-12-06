import { describe, expect, it, vi } from "vitest";
import { ApiError, apiGet, apiPost } from "@/lib/client/api";

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("api client", () => {
  it("returns JSON on success", async () => {
    mockFetch(200, { ok: true, n: 3 });
    await expect(apiGet<{ n: number }>("/api/x")).resolves.toEqual({ ok: true, n: 3 });
  });

  it("uses the server error message", async () => {
    mockFetch(500, { error: "X" });
    await expect(apiGet("/api/x")).rejects.toMatchObject({ message: "X", status: 500 });
  });

  it("on 401 sends the user to login with the current page", async () => {
    mockFetch(401, { error: "Unauthorized" });
    const assign = vi.fn();
    vi.stubGlobal("location", { pathname: "/hoc-bu", assign });
    const err: any = await apiGet("/api/x").catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(assign).toHaveBeenCalledWith("/login?next=%2Fhoc-bu");
  });

  it("apiPost sends JSON with credentials", async () => {
    const fn = mockFetch(200, { ok: true });
    await apiPost("/api/y", { a: 1 });
    const [url, init] = fn.mock.calls[0];
    expect(url).toBe("/api/y");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(JSON.parse(init.body)).toEqual({ a: 1 });
  });

  it("does not redirect for auth endpoints (wrong password stays on the form)", async () => {
    mockFetch(401, { error: "Sai thông tin đăng nhập" });
    const assign = vi.fn();
    vi.stubGlobal("location", { pathname: "/login", assign });
    await expect(apiPost("/api/auth/login", {})).rejects.toMatchObject({ message: "Sai thông tin đăng nhập" });
    expect(assign).not.toHaveBeenCalled();
  });
});

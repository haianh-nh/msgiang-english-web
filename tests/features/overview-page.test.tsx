import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import type { Role, SessionUser } from "@/lib/client/roles";

let currentUser: SessionUser;
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout: vi.fn() }) }));

import { OverviewPage } from "@/features/overview/OverviewPage";

const MONDAY = "2026-12-07";
const asUser = (...roles: Role[]) => {
  currentUser = { id: "u1", name: "Cô Giang", phone: "0901", email: "", roles, status: "active", mustChangePassword: false };
};

const classesBody = {
  ok: true,
  teachers: [{ id: "t1", userId: "u1", phone: "0901", name: "Cô Giang" }],
  classes: [
    { id: "c1", name: "G3.1", teacherId: "t1", taId: null, time: "17h30 - 19h00 Mon", status: "active", startDate: "2026-06-01", endDate: "", students: [{ id: "s1" }, { id: "s2" }] },
  ],
};

type Routes = Record<string, { status: number; body: unknown }>;
function mockApi(routes: Routes) {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(url);
    const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
    const r = hit ? hit[1] : { status: 404, body: { error: "not mocked" } };
    return new Response(JSON.stringify(r.body), { status: r.status });
  }));
  return calls;
}

const okRoutes = (): Routes => ({
  "/api/classes": { status: 200, body: classesBody },
  "/api/schedule/state": { status: 200, body: { ok: true, classCancellations: {}, classMakeupSessions: [], attendanceSessions: {} } },
  "/api/makeup/state": { status: 200, body: { ok: true, absenceRecords: [{ id: "a1", status: "pending", sourceClassId: "c1" }] } },
  "/api/tuition/state": { status: 200, body: { ok: true, monthKey: "2026-12", rollups: { s1: { amount: 1000000 } }, payments: {} } },
});

const renderPage = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>
      <OverviewPage today={MONDAY} />
    </SWRConfig>,
  );

describe("OverviewPage", () => {
  it("greets the user with the Vietnamese date", async () => {
    asUser("admin");
    mockApi(okRoutes());
    renderPage();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Xin chào, Cô Giang");
    expect(screen.getByText("Thứ 2, 07/12/2026")).toBeTruthy();
  });

  it("receptionist: no tuition card and no tuition request", async () => {
    asUser("receptionist");
    const calls = mockApi(okRoutes());
    renderPage();
    await screen.findByText("G3.1");
    expect(screen.queryByRole("heading", { name: /Học phí/ })).toBeNull();
    expect(calls.some((u) => u.startsWith("/api/tuition"))).toBe(false);
  });

  it("admin sees the tuition card", async () => {
    asUser("admin");
    mockApi(okRoutes());
    renderPage();
    const card = (await screen.findByRole("heading", { name: /Học phí/ })).closest("section")!;
    expect(card.querySelector("a")!.getAttribute("href")).toBe("/hoc-phi");
    expect(await within(card).findByText(/1\.000\.000/)).toBeTruthy();
  });

  it("a failing makeup API shows a retry button while other cards still load", async () => {
    asUser("admin");
    const routes = okRoutes();
    routes["/api/makeup/state"] = { status: 500, body: { error: "Lỗi học bù" } };
    mockApi(routes);
    renderPage();
    const makeupCard = (await screen.findByRole("heading", { name: "Chờ xếp học bù" })).closest("section")!;
    expect(await within(makeupCard).findByText("Không tải được: Lỗi học bù")).toBeTruthy();
    expect(within(makeupCard).getByRole("button", { name: "Thử lại" })).toBeTruthy();
    expect(await screen.findByText("G3.1")).toBeTruthy();
  });

  it("retry refetches", async () => {
    asUser("admin");
    const routes = okRoutes();
    routes["/api/makeup/state"] = { status: 500, body: { error: "Lỗi học bù" } };
    const calls = mockApi(routes);
    renderPage();
    const btn = await screen.findByRole("button", { name: "Thử lại" });
    const before = calls.filter((u) => u.startsWith("/api/makeup")).length;
    await userEvent.setup().click(btn);
    await vi.waitFor(() => expect(calls.filter((u) => u.startsWith("/api/makeup")).length).toBeGreaterThan(before));
  });

  it("shows an empty message when there is no class today", async () => {
    asUser("admin");
    mockApi(okRoutes());
    render(
      <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
        <OverviewPage today="2026-12-08" />
      </SWRConfig>,
    );
    expect(await screen.findByText("Hôm nay không có lớp")).toBeTruthy();
  });

  it("cards link to their pages", async () => {
    asUser("admin");
    mockApi(okRoutes());
    renderPage();
    const link = (name: string | RegExp) => screen.getByRole("heading", { name }).closest("a")!.getAttribute("href");
    await screen.findByText("G3.1");
    expect(link("Lịch hôm nay")).toBe("/lich-day");
    expect(link("Chờ xếp học bù")).toBe("/hoc-bu");
    expect(link("Lớp & học sinh")).toBe("/lop-hoc");
  });

  it("teacher: class card is not a link (teachers have no Lớp học page)", async () => {
    asUser("teacher");
    mockApi(okRoutes());
    renderPage();
    await screen.findByText("G3.1");
    expect(screen.getByRole("heading", { name: "Lớp & học sinh" }).closest("a")).toBeNull();
  });
});

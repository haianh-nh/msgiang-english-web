import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import type { Role, SessionUser } from "@/lib/client/roles";

let currentUser: SessionUser;
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout: vi.fn() }) }));

import { MakeupPage } from "@/features/makeup/MakeupPage";

const asUser = (...roles: Role[]) => {
  currentUser = { id: "ut", name: "Cô T", phone: "02", email: "", roles, status: "active", mustChangePassword: false };
};
const vn = (s: string) => Date.parse(`${s}:00+07:00`);
const k = (cls: string, date: string, day: string, t = "17:30-19:00") => `${cls}|${date}|${day}|${t}`;

const makeupState = {
  ok: true,
  students: { s1: { id: "s1", name: "An", classId: "c1" }, s2: { id: "s2", name: "Bình", classId: "c1" } },
  supportClasses: [{ id: "c1", name: "G3.1" }, { id: "c2", name: "G3.2" }],
  absenceRecords: [
    { id: "a1", studentId: "s1", sourceClassId: "c1", sourceSessionKey: k("c1", "2026-11-30", "Mon"), status: "pending" },
    { id: "a2", studentId: "s2", sourceClassId: "c1", sourceSessionKey: k("c1", "2026-11-30", "Mon"), status: "scheduled" },
  ],
  makeupPlans: [
    { id: "p2", absenceId: "a2", studentId: "s2", sourceClassId: "c1", sourceSessionKey: k("c1", "2026-11-30", "Mon"), targetClassId: "c2", targetSessionKey: k("c2", "2026-12-08", "Tue"), status: "scheduled" },
  ],
  attendanceSessions: {},
};
const classesBody = {
  teachers: [{ id: "t1", userId: "ut", phone: "02", name: "Cô T" }, { id: "t2", name: "Cô U" }],
  classes: [
    { id: "c1", name: "G3.1", teacherId: "t1", teacher: "Cô T", time: "17h30 - 19h00 Mon; Thu", status: "active", startDate: "2026-06-01", students: [{ id: "s1" }, { id: "s2" }] },
    { id: "c2", name: "G3.2", teacherId: "t2", teacher: "Cô U", time: "17h30 - 19h00 Tue; Sun", status: "active", startDate: "2026-06-01", students: [{ id: "s9" }] },
  ],
};

function mockApi(opts: { classes?: typeof classesBody.classes } = {}) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const json = (b: unknown) => new Response(JSON.stringify(b));
    if (url.startsWith("/api/makeup/months")) return json({ months: ["2026-12", "2026-11"] });
    if (url.startsWith("/api/makeup/state")) return json(makeupState);
    if (url.startsWith("/api/classes")) return json({ ...classesBody, classes: opts.classes ?? classesBody.classes });
    if (url.startsWith("/api/schedule/state")) return json({ classCancellations: {}, classMakeupSessions: [], makeupPlans: makeupState.makeupPlans, attendanceSessions: {} });
    if (url.startsWith("/api/makeup/plans") || url.startsWith("/api/schedule/tutoring")) return json({ ok: true });
    return new Response("{}", { status: 404 });
  }));
  return calls;
}

const renderPage = () =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>
      <MakeupPage today="2026-12-06" nowMs={vn("2026-12-06T16:00")} />
    </SWRConfig>,
  );

describe("MakeupPage", () => {
  it("shows the month's numbers and lists, with names from the server", async () => {
    asUser("admin");
    const calls = mockApi();
    renderPage();
    const select = await screen.findByLabelText("Tháng");
    await userEvent.setup().selectOptions(select, "2026-11");
    expect(await screen.findByText("An")).toBeTruthy();
    expect(calls.some((c) => c.url === "/api/makeup/state?month=2026-11")).toBe(true);
    const active = screen.getByRole("region", { name: /Đã xếp/ });
    expect(within(active).getByText("Bình")).toBeTruthy();
    expect(within(active).getByText(/Học bù G3\.2 · Thứ 3 08\/12\/2026/)).toBeTruthy();
  });

  it("places a pending student into a lesson of another class that has not started", async () => {
    asUser("admin");
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.selectOptions(await screen.findByLabelText("Tháng"), "2026-11");
    const pending = await screen.findByRole("region", { name: /Chờ xếp/ });
    await u.click(within(await within(pending).findByText("An").then((el) => el.closest("li") as HTMLElement)).getByRole("button", { name: "Xếp" }));
    const dlg = screen.getByRole("dialog");
    const date = within(dlg).getByLabelText("Ngày học bù");
    await u.clear(date);
    await u.type(date, "2026-12-08");
    const option = await within(dlg).findByRole("radio", { name: /G3\.2/ });
    expect(within(dlg).queryByRole("radio", { name: /G3\.1/ })).toBeNull(); // own class excluded
    await u.click(option);
    await u.click(within(dlg).getByRole("button", { name: "Xếp 1 học sinh" }));
    const body = JSON.parse(String(calls.find((c) => c.url === "/api/makeup/plans")!.init!.body));
    expect(body).toMatchObject({ targetClassId: "c2", targetSessionKey: k("c2", "2026-12-08", "Tue"), cancelPlanIds: [] });
    expect(body.items[0]).toMatchObject({ absenceId: "a1", studentId: "s1", sourceClassId: "c1" });
    expect(await screen.findByRole("status")).toBeTruthy();
  });

  it("cancelling a placement needs a second click", async () => {
    asUser("manager");
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.selectOptions(await screen.findByLabelText("Tháng"), "2026-11");
    const active = await screen.findByRole("region", { name: /Đã xếp/ });
    await u.click(await within(active).findByRole("button", { name: "Hủy" }));
    expect(calls.some((c) => c.url.startsWith("/api/makeup/plans/"))).toBe(false);
    await u.click(within(active).getByRole("button", { name: "Xác nhận hủy" }));
    const del = calls.find((c) => c.url === "/api/makeup/plans/p2")!;
    expect(del.init!.method).toBe("DELETE");
  });

  it("teachers do not get manager tools or cancel buttons for other classes", async () => {
    asUser("teacher");
    mockApi({ classes: [classesBody.classes[0]] }); // a teacher's /api/classes only has their own class
    renderPage();
    await userEvent.setup().selectOptions(await screen.findByLabelText("Tháng"), "2026-11");
    await screen.findByText("Bình");
    expect(screen.queryByRole("button", { name: "Thêm lớp học kèm" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Xóa dữ liệu tháng" })).toBeNull();
    expect(within(screen.getByRole("region", { name: /Đã xếp/ })).queryByRole("button", { name: "Hủy" })).toBeNull();
  });

  it("creates a tutoring class from pending students of every month", async () => {
    asUser("admin");
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Thêm lớp học kèm" }));
    const dlg = screen.getByRole("dialog");
    await u.type(within(dlg).getByLabelText("Tên lớp học kèm"), "Kèm G3");
    await u.selectOptions(within(dlg).getByLabelText("Giáo viên dạy"), "t2");
    await u.click(within(dlg).getByRole("checkbox", { name: /An · G3\.1/ }));
    await u.click(within(dlg).getByRole("button", { name: "Tạo lớp học kèm" }));
    const body = JSON.parse(String(calls.find((c) => c.url === "/api/schedule/tutoring")!.init!.body));
    expect(body).toMatchObject({ name: "Kèm G3", teacherId: "t2", date: "2026-12-06", start: "19:00", end: "20:30", absenceIds: ["a1"] });
  });
});

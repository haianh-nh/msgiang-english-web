import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import type { Role, SessionUser } from "@/lib/client/roles";

let currentUser: SessionUser;
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout: vi.fn() }) }));

import { SchedulePage } from "@/features/schedule/SchedulePage";

const asUser = (...roles: Role[]) => {
  currentUser = { id: "ut", name: "Cô T", phone: "02", email: "", roles, status: "active", mustChangePassword: false };
};
const vn = (s: string) => Date.parse(`${s}:00+07:00`);
const KEY = "c1|2026-11-30|Mon|17:30-19:00";

const classesBody = {
  teachers: [{ id: "t1", userId: "ut", phone: "02", name: "Cô T" }],
  classes: [{ id: "c1", name: "G3.1", teacherId: "t1", teacher: "Cô T", time: "17h30 - 19h00 Mon; Thu", status: "active", startDate: "2026-06-01", students: [{ id: "s1", name: "An" }, { id: "s2", name: "Bình" }] }],
};
const scheduleBody = (extra: Record<string, unknown> = {}) => ({
  ok: true,
  classCancellations: { "c1|2026-12-03|Thu|17:30-19:00": { classId: "c1", reason: "Nghỉ lễ" } },
  classMakeupSessions: [],
  makeupPlans: [{ id: "p1", studentId: "s9", sourceClassId: "c7", targetSessionKey: KEY, status: "scheduled" }],
  makeupStudents: { s9: { id: "s9", name: "Dũng", classId: "c7", className: "G3.2" } },
  attendanceSessions: {},
  ...extra,
});

function mockApi(opts: { schedule?: unknown; save?: { status: number; body: unknown }; saveDelay?: number } = {}) {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    if (url.startsWith("/api/classes")) return new Response(JSON.stringify(classesBody));
    if (url.startsWith("/api/schedule/state")) return new Response(JSON.stringify(opts.schedule ?? scheduleBody()));
    if (url.startsWith("/api/schedule/cancellations") || url.startsWith("/api/schedule/class-makeup")) {
      return new Response(JSON.stringify({ ok: true }));
    }
    if (url.startsWith("/api/attendance/save")) {
      if (opts.saveDelay) await new Promise((r) => setTimeout(r, opts.saveDelay));
      const r = opts.save ?? { status: 200, body: { ok: true } };
      return new Response(JSON.stringify(r.body), { status: r.status });
    }
    return new Response("{}", { status: 404 });
  }));
  return calls;
}

const renderPage = (now: number) =>
  render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>
      <SchedulePage today="2026-11-30" nowMs={now} />
    </SWRConfig>,
  );

async function openMonday() {
  const cards = await screen.findAllByRole("button", { name: /G3\.1.*17:30/ });
  const card = cards.find((c) => !/Nghỉ/.test(c.getAttribute("aria-label") || ""))!;
  await userEvent.setup().click(card);
  return screen.getByRole("dialog");
}

describe("SchedulePage", () => {
  it("shows the week, a cancelled lesson and status counts", async () => {
    asUser("teacher");
    mockApi();
    renderPage(vn("2026-11-30T18:00"));
    expect(await screen.findByText("30/11 – 06/12/2026")).toBeTruthy();
    expect(await screen.findByText("Nghỉ lễ")).toBeTruthy();
    expect(screen.getByText("Đang dạy: 1")).toBeTruthy();
    expect(screen.getByText("Nghỉ: 1")).toBeTruthy();
  });

  it("week navigation requests the next week", async () => {
    asUser("teacher");
    const calls = mockApi();
    renderPage(vn("2026-11-30T18:00"));
    await screen.findByText("30/11 – 06/12/2026");
    await userEvent.setup().click(screen.getByRole("button", { name: "Tuần sau ›" }));
    await vi.waitFor(() => expect(calls.some((c) => c.url.includes("start=2026-12-07&end=2026-12-14"))).toBe(true));
  });

  it("attendance: makeup student from another class is listed and saved", async () => {
    asUser("teacher");
    const calls = mockApi();
    renderPage(vn("2026-11-30T18:00"));
    const dlg = await openMonday();
    expect(within(dlg).getByText("Dũng")).toBeTruthy();
    expect(within(dlg).getByText(/G3\.2/)).toBeTruthy();
    const u = userEvent.setup();
    const binhRow = within(dlg).getByText("Bình").closest("li")!;
    await u.click(within(binhRow).getByRole("button", { name: "Vắng" }));
    await u.type(within(binhRow).getByPlaceholderText("Ghi chú"), "ốm");
    await u.click(within(dlg).getByRole("button", { name: "Lưu điểm danh" }));
    await vi.waitFor(() => expect(calls.some((c) => c.url === "/api/attendance/save")).toBe(true));
    const body = JSON.parse(String(calls.find((c) => c.url === "/api/attendance/save")!.init!.body));
    expect(body.rows.official_s2).toEqual({ studentId: "s2", type: "official", status: "absent", note: "ốm" });
    expect(body.rows.official_s1.status).toBe("present");
    expect(body.rows.makeup_s9.type).toBe("makeup");
    expect(await screen.findByRole("status")).toBeTruthy();
  });

  it("double click on save sends one request", async () => {
    asUser("teacher");
    const calls = mockApi({ saveDelay: 50 });
    renderPage(vn("2026-11-30T18:00"));
    const dlg = await openMonday();
    const btn = within(dlg).getByRole("button", { name: "Lưu điểm danh" });
    const u = userEvent.setup();
    await u.dblClick(btn);
    await vi.waitFor(() => expect(calls.filter((c) => c.url === "/api/attendance/save").length).toBe(1));
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(calls.filter((c) => c.url === "/api/attendance/save").length).toBe(1);
  });

  it("server error keeps the choices and shows the message", async () => {
    asUser("teacher");
    mockApi({ save: { status: 403, body: { error: "Bạn chưa được phân công." } } });
    renderPage(vn("2026-11-30T18:00"));
    const dlg = await openMonday();
    const u = userEvent.setup();
    const anRow = within(dlg).getByText("An").closest("li")!;
    await u.click(within(anRow).getByRole("button", { name: "Muộn" }));
    await u.click(within(dlg).getByRole("button", { name: "Lưu điểm danh" }));
    expect(await within(dlg).findByText("Bạn chưa được phân công.")).toBeTruthy();
    expect(within(anRow).getByRole("button", { name: "Muộn" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("teacher the next day: saved attendance is read-only", async () => {
    asUser("teacher");
    mockApi({ schedule: scheduleBody({ attendanceSessions: { ["att_" + KEY]: { saved: true, rows: { official_s1: { studentId: "s1", type: "official", status: "absent", note: "" } } } } }) });
    renderPage(vn("2026-12-01T09:00"));
    const dlg = await openMonday();
    expect(within(dlg).queryByRole("button", { name: /Lưu/ })).toBeNull();
    expect(within(dlg).queryByRole("button", { name: "Sửa điểm danh" })).toBeNull();
    const anRow = within(dlg).getByText("An").closest("li")!;
    expect(within(anRow).getByRole("button", { name: "Vắng" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("admin the next day can reopen and save", async () => {
    asUser("admin");
    mockApi({ schedule: scheduleBody({ attendanceSessions: { ["att_" + KEY]: { saved: true, rows: {} } } }) });
    renderPage(vn("2026-12-01T09:00"));
    const dlg = await openMonday();
    const u = userEvent.setup();
    await u.click(within(dlg).getByRole("button", { name: "Sửa điểm danh" }));
    expect(within(dlg).getByRole("button", { name: "Lưu lại điểm danh" })).toBeTruthy();
  });

  it("before the lesson: nobody can save", async () => {
    asUser("admin");
    mockApi();
    renderPage(vn("2026-11-30T09:00"));
    const dlg = await openMonday();
    expect(within(dlg).queryByRole("button", { name: /Lưu/ })).toBeNull();
    expect(within(dlg).getByText(/Điểm danh mở từ 17:30/)).toBeTruthy();
  });

  it("a saved lesson shows how many students were absent, and the week total", async () => {
    asUser("admin");
    mockApi({ schedule: scheduleBody({ attendanceSessions: { ["att_" + KEY]: { saved: true, rows: {
      official_s1: { studentId: "s1", type: "official", status: "present" },
      official_s2: { studentId: "s2", type: "official", status: "absent" },
      makeup_s9: { studentId: "s9", type: "makeup", status: "late" },
    } } } }) });
    renderPage(vn("2026-11-30T19:30"));
    const card = (await screen.findAllByRole("button", { name: /G3\.1 17:30.*vắng 1/ }))[0];
    expect(within(card).getByText("Vắng 1")).toBeTruthy();
    expect(within(card).getByText("Muộn 1")).toBeTruthy();
    expect(screen.getByText("Lượt vắng: 1")).toBeTruthy();
  });

  describe("cancel and class makeup", () => {
    const cancelledCard = async () => (await screen.findAllByRole("button", { name: /G3\.1.*Nghỉ/ }))[0];

    it("admin cancels a lesson from the attendance popup with a reason", async () => {
      asUser("admin");
      const calls = mockApi();
      renderPage(vn("2026-11-30T17:40"));
      const u = userEvent.setup();
      const dlg = await openMonday();
      await u.click(within(dlg).getByRole("button", { name: "Cho nghỉ buổi này" }));
      const box = screen.getByRole("dialog");
      expect(within(box).getByText(/khấu trừ tiền buổi nghỉ/)).toBeTruthy();
      const reason = within(box).getByLabelText("Lý do cho nghỉ");
      await u.clear(reason);
      await u.type(reason, "Mất điện");
      // Who is absent must be chosen: it decides whether fixed-salary staff lose the hours.
      await u.click(within(box).getByRole("button", { name: "Cho nghỉ lớp" }));
      expect(within(box).getByRole("alert").textContent).toMatch(/Giáo viên nghỉ hay Trung tâm nghỉ/);
      await u.click(within(box).getByLabelText(/Trung tâm nghỉ/));
      await u.click(within(box).getByRole("button", { name: "Cho nghỉ lớp" }));
      const call = calls.find((c) => c.url === "/api/schedule/cancellations")!;
      expect(JSON.parse(String(call.init!.body))).toMatchObject({ sessionKey: KEY, classId: "c1", date: "2026-11-30", day: "Mon", start: "17:30", end: "19:00", reason: "Mất điện", absenceType: "center" });
      expect(await screen.findByRole("status")).toBeTruthy();
    });

    it("no cancel button when attendance was already saved, or for teachers", async () => {
      asUser("admin");
      mockApi({ schedule: scheduleBody({ attendanceSessions: { ["att_" + KEY]: { saved: true, rows: {} } } }) });
      renderPage(vn("2026-11-30T17:40"));
      expect(within(await openMonday()).queryByRole("button", { name: "Cho nghỉ buổi này" })).toBeNull();
    });

    it("teachers cannot open a cancelled lesson", async () => {
      asUser("teacher");
      mockApi();
      renderPage(vn("2026-11-30T17:40"));
      await screen.findByText("Nghỉ lễ");
      expect(screen.queryAllByRole("button", { name: /G3\.1.*Nghỉ/ })).toHaveLength(0);
    });

    it("admin schedules a class makeup for a cancelled lesson; the weekday comes from the date", async () => {
      asUser("manager");
      const calls = mockApi();
      renderPage(vn("2026-11-30T17:40"));
      const u = userEvent.setup();
      await u.click(await cancelledCard());
      const box = screen.getByRole("dialog");
      expect(within(box).getByText("Chưa xếp")).toBeTruthy();
      await u.click(within(box).getByRole("button", { name: "Xếp lịch dạy bù" }));
      expect((within(box).getByLabelText("Ngày dạy bù") as HTMLInputElement).value).toBe("2026-12-10");
      expect((within(box).getByLabelText("Giáo viên dạy bù") as HTMLSelectElement).value).toBe("t1");
      await u.selectOptions(within(box).getByLabelText("Khung giờ"), "18:00-19:30");
      await u.click(within(box).getByRole("button", { name: "Lưu lịch dạy bù" }));
      const body = JSON.parse(String(calls.find((c) => c.url === "/api/schedule/class-makeup")!.init!.body));
      expect(body).toMatchObject({ sourceSessionKey: "c1|2026-12-03|Thu|17:30-19:00", classId: "c1", date: "2026-12-10", day: "Thu", start: "18:00", end: "19:30", teacherId: "t1" });
    });

    it("reopening asks for a second click before calling the server", async () => {
      asUser("admin");
      const calls = mockApi({ schedule: scheduleBody({ classMakeupBySource: { "c1|2026-12-03|Thu|17:30-19:00": { id: "m1", date: "2026-12-05", start: "09:00", end: "10:30", teacherId: "t1", reason: "Dạy bù" } } }) });
      renderPage(vn("2026-11-30T17:40"));
      const u = userEvent.setup();
      expect(await screen.findByText("Dạy bù 05/12 09:00")).toBeTruthy();
      await u.click(await cancelledCard());
      const box = screen.getByRole("dialog");
      await u.click(within(box).getByRole("button", { name: "Mở lại buổi học" }));
      expect(calls.some((c) => c.url.startsWith("/api/schedule/cancellations"))).toBe(false);
      expect(within(box).getByText(/hủy lịch dạy bù liên quan/)).toBeTruthy();
      await u.click(within(box).getByRole("button", { name: "Xác nhận mở lại" }));
      const del = calls.find((c) => c.url.startsWith("/api/schedule/cancellations"))!;
      expect(del.init!.method).toBe("DELETE");
      expect(del.url).toContain(encodeURIComponent("c1|2026-12-03|Thu|17:30-19:00"));
    });
  });
});

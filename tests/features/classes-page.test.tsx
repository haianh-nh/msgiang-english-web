import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import type { Role, SessionUser } from "@/lib/client/roles";

let currentUser: SessionUser;
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout: vi.fn() }) }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/lop-hoc" }));

import { ClassesPage } from "@/features/classes/ClassesPage";
import { ClassDetailPage } from "@/features/classes/ClassDetailPage";

const asUser = (...roles: Role[]) => {
  currentUser = { id: "u1", name: "Admin", phone: "01", email: "", roles, status: "active", mustChangePassword: false };
};

const classesBody = {
  teachers: [{ id: "t1", name: "Cô Chi", status: "active" }, { id: "t2", name: "Cô Bích", status: "active" }],
  classes: [
    { id: "c1", name: "G3.1", teacher: "Cô Chi", teacherId: "t1", time: "17h30 - 19h00 Mon; 17h30 - 19h00 Thu", status: "active", startDate: "2026-06-01",
      students: [{ id: "s1", name: "An", parentName: "Mẹ An", parentPhone: "0901", contactInfo: "Zalo mẹ", note: "" }, { id: "s2", name: "Bình" }] },
    { id: "c2", name: "G3.2", teacher: "Cô Bích", teacherId: "t2", time: "17h00 - 18h30 Tue", status: "active", students: [] },
    { id: "c0", name: "G2.1", teacher: "Cô Chi", time: "17h00 - 18h30 Wed", status: "ended", endDate: "2026-05-30", students: [{ id: "s9", name: "Cũ" }] },
    { id: "k1", name: "Học kèm G3", note: "__tutoring_session__", status: "active", students: [] },
  ],
};

function mockApi() {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const method = init?.method && init.method !== "GET" ? init.method : undefined;
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (url === "/api/classes" && !method) return json(classesBody);
    if (url === "/api/classes" && method === "POST") return json({ ok: true, class: { id: "new1" } });
    if (url.startsWith("/api/schedule/state")) return json({ makeupPlans: [], makeupStudents: {} });
    if (url.startsWith("/api/classes/c1") && method === "DELETE") {
      return JSON.parse(String(init.body)).password === "right" ? json({ ok: true }) : json({ error: "Mật khẩu xác nhận không đúng" }, 403);
    }
    if (method) return json({ ok: true });
    return json({}, 404);
  }));
  return calls;
}

const wrap = (ui: React.ReactNode) => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{ui}</SWRConfig>);
const body = (calls: { url: string; init?: RequestInit }[], url: string, method: string) =>
  JSON.parse(String(calls.find((c) => c.url === url && c.init?.method === method)!.init!.body));

describe("ClassesPage", () => {
  it("lists active classes by grade, hides tutoring classes, ended classes collapsed", async () => {
    asUser("admin");
    mockApi();
    wrap(<ClassesPage today="2026-12-06" />);
    const grade = await screen.findByRole("region", { name: "Khối 3" });
    expect(within(grade).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/lop-hoc/c1", "/lop-hoc/c2"]);
    expect(within(grade).getByText("Thứ 2, Thứ 5 · 17:30–19:00")).toBeTruthy();
    expect(screen.queryByText("Học kèm G3")).toBeNull();
    expect(screen.queryByText("G2.1")).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: /Lớp đã học \(1\)/ }));
    expect(screen.getByText("G2.1")).toBeTruthy();
    expect(screen.getByText("2 lớp đang học · 2 học sinh")).toBeTruthy();
  });

  it("search finds students and their class", async () => {
    asUser("admin");
    mockApi();
    wrap(<ClassesPage today="2026-12-06" />);
    await screen.findByText("G3.1");
    await userEvent.setup().type(screen.getByLabelText("Tìm lớp"), "binh");
    expect(screen.getByRole("link", { name: /Bình · G3\.1/ })).toBeTruthy();
  });

  it("creates a class with its weekly schedule", async () => {
    asUser("manager");
    const calls = mockApi();
    wrap(<ClassesPage today="2026-12-06" />);
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "+ Tạo lớp" }));
    const dlg = screen.getByRole("dialog");
    await u.type(within(dlg).getByLabelText("Tên lớp"), "G4.3");
    await u.selectOptions(within(dlg).getByLabelText("Giáo viên"), "t2");
    await u.selectOptions(within(dlg).getByLabelText("Buổi 2 · Ngày học"), "Thu");
    await u.click(within(dlg).getByRole("button", { name: "Tạo lớp" }));
    expect(body(calls, "/api/classes", "POST")).toMatchObject({
      name: "G4.3", teacherId: "t2", startDate: "2026-12-07",
      schedules: [{ day: "Mon", start: "17:00", end: "18:30" }, { day: "Thu", start: "17:00", end: "18:30" }],
    });
    expect(push).toHaveBeenCalledWith("/lop-hoc/new1");
  });
});

describe("ClassDetailPage", () => {
  it("edits a student's details", async () => {
    asUser("receptionist");
    const calls = mockApi();
    wrap(<ClassDetailPage id="c1" today="2026-12-06" />);
    const u = userEvent.setup();
    const row = (await screen.findByText("An")).closest("li") as HTMLElement;
    expect(within(row).getByText("Mẹ An · 0901 · Zalo mẹ")).toBeTruthy();
    await u.click(within(row).getByRole("button", { name: "Sửa" }));
    const dlg = screen.getByRole("dialog");
    const phone = within(dlg).getByLabelText("Số điện thoại");
    await u.clear(phone);
    await u.type(phone, "0987 654 321");
    await u.click(within(dlg).getByRole("button", { name: "Lưu thay đổi" }));
    expect(body(calls, "/api/students/s1", "PATCH")).toEqual({ name: "An", parentName: "Mẹ An", parentPhone: "0987 654 321", contact: "Zalo mẹ", note: "", studyNote: "" });
    expect(await screen.findByRole("status")).toBeTruthy();
  });

  it("deleting a class needs the password, checked by the server", async () => {
    asUser("admin");
    const calls = mockApi();
    wrap(<ClassDetailPage id="c1" today="2026-12-06" />);
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Xóa lớp" }));
    const dlg = screen.getByRole("dialog");
    await u.click(within(dlg).getByRole("button", { name: "Xác nhận xóa lớp" }));
    expect(within(dlg).getByRole("alert").textContent).toMatch(/mật khẩu/i);
    expect(calls.some((c) => c.init?.method === "DELETE")).toBe(false);
    await u.type(within(dlg).getByLabelText("Mật khẩu của bạn"), "wrong");
    await u.click(within(dlg).getByRole("button", { name: "Xác nhận xóa lớp" }));
    expect(await within(dlg).findByText("Mật khẩu xác nhận không đúng")).toBeTruthy();
    await u.clear(within(dlg).getByLabelText("Mật khẩu của bạn"));
    await u.type(within(dlg).getByLabelText("Mật khẩu của bạn"), "right");
    await u.click(within(dlg).getByRole("button", { name: "Xác nhận xóa lớp" }));
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/lop-hoc"));
  });

  it("transfer a student sends the target class and date", async () => {
    asUser("admin");
    const calls = mockApi();
    wrap(<ClassDetailPage id="c1" today="2026-12-06" />);
    const u = userEvent.setup();
    const row = (await screen.findByText("Bình")).closest("li") as HTMLElement;
    await u.click(within(row).getByRole("button", { name: "Chuyển lớp" }));
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getAllByRole("option").map((o) => o.textContent)).toEqual(["G3.2 · 0 học sinh"]); // no ended/tutoring/same class
    await u.click(within(dlg).getByRole("button", { name: "Xác nhận chuyển lớp" }));
    expect(body(calls, "/api/students/s2/transfer", "POST")).toMatchObject({ targetClassId: "c2", transferDate: "2026-12-06" });
  });

  it("promotes the class: suggested name, selected students, old class ends the day before", async () => {
    asUser("admin");
    const calls = mockApi();
    wrap(<ClassDetailPage id="c1" today="2026-12-06" />);
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Chuyển cả lớp" }));
    const dlg = screen.getByRole("dialog");
    expect((within(dlg).getByLabelText("Tên lớp mới") as HTMLInputElement).value).toBe("G4.1");
    await u.click(within(dlg).getByRole("checkbox", { name: "Bình" }));
    await u.click(within(dlg).getByRole("button", { name: "Tạo lớp mới & chuyển lớp" }));
    expect(body(calls, "/api/classes/transfer", "POST")).toMatchObject({ sourceClassId: "c1", name: "G4.1", studentIds: ["s1"], startDate: "2026-12-07", oldEndDate: "2026-12-06" });
  });

  it("ended classes are read-only", async () => {
    asUser("admin");
    mockApi();
    wrap(<ClassDetailPage id="c0" today="2026-12-06" />);
    expect(await screen.findByText(/Lớp đã kết thúc\. Dữ liệu được khóa/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sửa lớp" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Sửa" })).toBeNull();
    expect(screen.getByRole("button", { name: "Lịch sử" })).toBeTruthy();
  });
});

describe("ImportDialog", () => {
  it("uploads the file as multipart and shows the summary", async () => {
    const { ImportDialog } = await import("@/features/classes/ImportDialog");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ rows: 3, classCount: 1, studentCount: 2, skipped: 0, errors: [{ row: 4, error: "x" }] })));
    vi.stubGlobal("fetch", fetchMock);
    const { container } = render(<ImportDialog onClose={() => {}} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["a,b"], "lop.csv", { type: "text/csv" }));
    await userEvent.click(screen.getByRole("button", { name: "Nhập" }));
    expect(await screen.findByText(/thêm 1 lớp mới, 2 học sinh mới/)).toBeTruthy();
    expect(screen.getByText("Dòng 4: x")).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/import/classes");
    expect(init.body).toBeInstanceOf(FormData);
  });
});

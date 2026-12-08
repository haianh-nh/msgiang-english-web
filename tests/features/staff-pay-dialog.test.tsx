import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import type { Role, SessionUser } from "@/lib/client/roles";

let currentUser: SessionUser;
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: any) => <a href={href}>{children}</a> }));
import { TeachersPage } from "@/features/teachers/TeachersPage";

const as = (...roles: Role[]) => { currentUser = { id: "me", name: "Tôi", phone: "0900", email: "", roles, status: "active", mustChangePassword: false }; };
const teachers = [{ id: "b", userId: "ub", name: "Cô Lan", phone: "0911", email: "", roles: ["teacher"], status: "active", mustChangePassword: false, note: "" }];

function serve() {
  const calls: { url: string; method: string; body: any }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method || "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const json = (b: unknown) => new Response(JSON.stringify(b));
    if (url === "/api/teachers" && method === "GET") return json({ teachers });
    if (url === "/api/teachers" && method === "POST") return json({ teacher: { id: "n1", name: "Thầy Mới", phone: "0933" }, tempPassword: "123456" });
    if (url === "/api/classes") return json({ classes: [] });
    if (url === "/api/payroll/staff") return json({ staff: [{ teacherId: "b", rate: null, bankReady: false }] });
    if (url.startsWith("/api/payroll/profile") && method === "GET") return json({ rates: [], bank: null, qrUrl: "" });
    if (url === "/api/payroll/profile") return json({ ok: true, teacherId: "n1" });
    return json({ ok: true });
  }));
  return calls;
}
const page = () => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><TeachersPage /></SWRConfig>);

describe("pay and bank in the staff dialog", () => {
  it("Admin: card flags missing pay; creating staff saves pay + bank", async () => {
    as("admin");
    const calls = serve();
    page();
    const card = await screen.findByRole("listitem", { name: "Cô Lan" });
    expect(await within(card).findByText("Chưa có thông tin lương")).toBeTruthy();

    await userEvent.click(screen.getByRole("button", { name: "+ Thêm nhân viên" }));
    await userEvent.type(screen.getByLabelText("Họ tên"), "Thầy Mới");
    await userEvent.type(screen.getByLabelText("SĐT (tên đăng nhập)"), "0933");
    await userEvent.selectOptions(screen.getByLabelText("Cách tính lương"), "fixed");
    await userEvent.type(screen.getByLabelText("Lương cứng / tháng (đ)"), "8000000");
    await userEvent.type(screen.getByLabelText("Dạy lớp chính (đ/giờ)"), "120000");
    await userEvent.type(screen.getByLabelText("Dạy 1-1 (đ/giờ)"), "200000");
    // A new person's first rate always starts at the first payroll month.
    expect((screen.getByLabelText("Áp dụng") as HTMLInputElement).value).toBe("Từ tháng 11/2026 (tháng đầu tính lương)");
    await userEvent.type(screen.getByLabelText("Số tài khoản"), "0123456789");
    await userEvent.click(screen.getByRole("button", { name: "Tạo tài khoản" }));
    await screen.findByLabelText("Mật khẩu tạm");
    const put = calls.find((c) => c.url === "/api/payroll/profile" && c.method === "PUT")!;
    expect(put.body).toMatchObject({ teacherId: "n1", pay: { payType: "fixed", baseSalary: 8000000, hourlyRate: 120000, oneOnOneRate: 200000, tutoringRate: null }, bank: { accountNumber: "0123456789" } });
  });

  it("Lễ tân never sees pay fields nor calls payroll APIs", async () => {
    as("receptionist");
    const calls = serve();
    page();
    await screen.findByRole("listitem", { name: "Cô Lan" });
    await userEvent.click(screen.getByRole("button", { name: "+ Thêm nhân viên" }));
    expect(screen.queryByLabelText("Cách tính lương")).toBeNull();
    expect(calls.some((c) => c.url.startsWith("/api/payroll"))).toBe(false);
  });
});

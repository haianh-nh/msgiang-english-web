import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import type { Role, SessionUser } from "@/lib/client/roles";

let currentUser: SessionUser;
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children }: any) => <a href={href}>{children}</a> }));
import { TeachersPage } from "@/features/teachers/TeachersPage";
import { SettingsPage } from "@/features/settings/SettingsPage";

const asUser = (...roles: Role[]) => { currentUser = { id: "me", name: "Tôi", phone: "0900", email: "", roles, status: "active", mustChangePassword: false }; };
const teachers = [
  { id: "a", userId: "ua", name: "Admin Giang", phone: "admin", email: "", roles: ["admin"], status: "active", mustChangePassword: false, note: "" },
  { id: "b", userId: "ub", name: "Cô Lan", phone: "0911", email: "", roles: ["teacher"], status: "active", mustChangePassword: true, note: "" },
  { id: "c", userId: "me", name: "Tôi", phone: "0900", email: "", roles: ["receptionist"], status: "active", mustChangePassword: false, note: "" },
];
const classes = [{ id: "k1", name: "Lớp 3A", teacherId: "b" }, { id: "k2", name: "Lớp cũ", teacherId: "b", status: "ended" }];

function mockApi() {
  const calls: { url: string; method: string; body: any }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method || "GET";
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const json = (b: unknown) => new Response(JSON.stringify(b));
    if (url === "/api/teachers" && method === "GET") return json({ teachers });
    if (url === "/api/classes") return json({ classes });
    if (url.endsWith("/reset-password")) return json({ tempPassword: "482913", phone: "0911", name: "Cô Lan" });
    if (url === "/api/settings" && method === "GET") return json({ settings: { center_name: "Ms.Giang", tuition_per_session: 70000, session_capacity: 15, tuition_bank_bin: "970407", tuition_bank_account: "4246388338", tuition_bank_holder: "CAO HUONG GIANG" } });
    return json({ ok: true });
  }));
  return calls;
}
const wrap = (el: React.ReactNode) => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{el}</SWRConfig>);

describe("TeachersPage", () => {
  it("receptionist: manages teachers only, sees active classes, gets the temp password once", async () => {
    asUser("receptionist");
    const calls = mockApi();
    wrap(<TeachersPage />);
    const lan = await screen.findByRole("listitem", { name: "Cô Lan" });
    expect(within(lan).getByText("Lớp 3A")).toBeTruthy();
    expect(within(lan).queryByText(/Lớp cũ/)).toBeNull();
    expect(within(lan).getByText(/Chưa đổi mật khẩu/)).toBeTruthy();
    expect(within(screen.getByRole("listitem", { name: "Admin Giang" })).queryByRole("button")).toBeNull();
    const me = screen.getByRole("listitem", { name: "Tôi" });
    expect(within(me).queryByRole("button", { name: "Cấp lại mật khẩu" })).toBeNull();

    await userEvent.click(within(lan).getByRole("button", { name: "Cấp lại mật khẩu" }));
    await userEvent.click(screen.getByRole("button", { name: "Cấp mật khẩu mới" }));
    expect((await screen.findByLabelText("Mật khẩu tạm")).textContent).toBe("482913");
    expect(calls.some((c) => c.url === "/api/teachers/b/reset-password" && c.method === "POST")).toBe(true);
  });

  it("editing without touching the role does not send roles", async () => {
    asUser("admin");
    const calls = mockApi();
    wrap(<TeachersPage />);
    const lan = await screen.findByRole("listitem", { name: "Cô Lan" });
    await userEvent.click(within(lan).getByRole("button", { name: "Sửa" }));
    const name = screen.getByDisplayValue("Cô Lan");
    await userEvent.clear(name);
    await userEvent.type(name, "Cô Lan Anh");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    const patch = calls.find((c) => c.method === "PATCH")!;
    expect(patch.body).toMatchObject({ id: "b", name: "Cô Lan Anh", status: "active" });
    expect(patch.body.roles).toBeUndefined();
  });
});

describe("SettingsPage", () => {
  it("non-admin sees only the account section; password change asks for the current one", async () => {
    asUser("teacher");
    const calls = mockApi();
    wrap(<SettingsPage />);
    expect(screen.getByRole("heading", { name: "Tài khoản" })).toBeTruthy();
    expect(screen.queryByText("Trung tâm")).toBeNull();
    expect(screen.queryByText("Tải file sao lưu")).toBeNull();
    await userEvent.type(screen.getByLabelText("Mật khẩu mới"), "abcdef");
    await userEvent.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "abcdef");
    await userEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/hiện tại/);
    await userEvent.type(screen.getByLabelText("Mật khẩu hiện tại"), "old123");
    await userEvent.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
    expect(await screen.findByText(/Đã đổi mật khẩu/)).toBeTruthy();
    expect(calls.find((c) => c.url === "/api/auth/change-password")!.body).toEqual({ password: "abcdef", currentPassword: "old123" });
  });

  it("admin saves only the changed settings", async () => {
    asUser("admin");
    const calls = mockApi();
    wrap(<SettingsPage />);
    const price = await screen.findByLabelText("Học phí mỗi buổi (đ)");
    await userEvent.clear(price);
    await userEvent.type(price, "80000");
    await userEvent.click(screen.getByRole("button", { name: "Lưu cài đặt" }));
    await screen.findByText("Đã lưu cài đặt trung tâm.");
    expect(calls.filter((c) => c.url === "/api/settings" && c.method === "POST").map((c) => c.body)).toEqual([{ key: "tuition_per_session", value: "80000" }]);
  });

  it("admin changes the account that receives tuition; the holder is typed in capitals without accents", async () => {
    asUser("admin");
    const calls = mockApi();
    wrap(<SettingsPage />);
    const bank = await screen.findByLabelText("Ngân hàng nhận học phí") as HTMLSelectElement;
    expect(bank.value).toBe("970407");
    await userEvent.selectOptions(bank, "970436");
    const holder = screen.getByLabelText("Chủ tài khoản");
    await userEvent.clear(holder);
    await userEvent.type(holder, "Nguyễn Văn An");
    expect((holder as HTMLInputElement).value).toBe("NGUYEN VAN AN");
    await userEvent.click(screen.getByRole("button", { name: "Lưu tài khoản" }));
    await screen.findByText("Đã lưu tài khoản nhận học phí.");
    expect(calls.filter((c) => c.url === "/api/settings" && c.method === "POST").map((c) => c.body)).toEqual([
      { key: "tuition_bank_bin", value: "970436" }, { key: "tuition_bank_holder", value: "NGUYEN VAN AN" },
    ]);
  });
});

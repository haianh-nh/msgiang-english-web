import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { LoginForm, safeNext } from "@/features/auth/LoginForm";
import { ChangePasswordForm } from "@/features/auth/ChangePasswordForm";

function setup(status: number, body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  const assign = vi.fn();
  vi.stubGlobal("location", { pathname: "/login", assign });
  return { fetchMock, assign };
}

async function fillLogin(phone: string, pw: string) {
  const u = userEvent.setup();
  if (phone) await u.type(screen.getByLabelText("Số điện thoại / tài khoản"), phone);
  if (pw) await u.type(screen.getByLabelText("Mật khẩu"), pw);
  await u.click(screen.getByRole("button", { name: "Đăng nhập" }));
}

describe("LoginForm", () => {
  it("empty submit shows a message and does not call the API", async () => {
    const { fetchMock } = setup(200, {});
    render(<LoginForm next={null} />);
    await fillLogin("", "");
    expect(await screen.findByText("Nhập số điện thoại và mật khẩu")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the server error and re-enables the button", async () => {
    setup(401, { error: "Sai thông tin đăng nhập" });
    render(<LoginForm next={null} />);
    await fillLogin("0900000000", "x");
    expect(await screen.findByText("Sai thông tin đăng nhập")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Đăng nhập" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("goes to next after login", async () => {
    const { fetchMock, assign } = setup(200, { ok: true, user: { mustChangePassword: false } });
    render(<LoginForm next="/hoc-bu" />);
    await fillLogin("0900000000", "secret");
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/hoc-bu"));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ phone: "0900000000", password: "secret" });
  });

  it("goes to change-password when required", async () => {
    const { assign } = setup(200, { ok: true, user: { mustChangePassword: true } });
    render(<LoginForm next="/hoc-bu" />);
    await fillLogin("0900000000", "secret");
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/doi-mat-khau"));
  });

  it.each([
    ["//evil.com", "/"],
    ["https://evil.com", "/"],
    ["/lich-day", "/lich-day"],
    [null, "/"],
  ])("safeNext(%s) = %s", (input, out) => expect(safeNext(input)).toBe(out));
});

describe("ChangePasswordForm", () => {
  it("rejects mismatched passwords", async () => {
    const { fetchMock } = setup(200, {});
    render(<ChangePasswordForm />);
    const u = userEvent.setup();
    await u.type(screen.getByLabelText("Mật khẩu mới"), "abcdef");
    await u.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "abcdeg");
    await u.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
    expect(await screen.findByText("Hai mật khẩu không khớp")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects short passwords", async () => {
    setup(200, {});
    render(<ChangePasswordForm />);
    const u = userEvent.setup();
    await u.type(screen.getByLabelText("Mật khẩu mới"), "abc");
    await u.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "abc");
    await u.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
    expect(await screen.findByText("Mật khẩu mới tối thiểu 6 ký tự")).toBeTruthy();
  });

  it("saves and goes home", async () => {
    const { fetchMock, assign } = setup(200, { ok: true });
    render(<ChangePasswordForm />);
    const u = userEvent.setup();
    await u.type(screen.getByLabelText("Mật khẩu mới"), "abcdef");
    await u.type(screen.getByLabelText("Nhập lại mật khẩu mới"), "abcdef");
    await u.click(screen.getByRole("button", { name: "Đổi mật khẩu" }));
    await vi.waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/auth/change-password");
  });
});

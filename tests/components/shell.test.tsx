import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Role, SessionUser } from "@/lib/client/roles";

let pathname = "/";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const logout = vi.fn();
let currentUser: SessionUser;
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout }) }));

import { AppShell } from "@/components/shell/AppShell";

const asUser = (...roles: Role[]) => {
  currentUser = { id: "u", name: "Cô Giang", phone: "09", email: "", roles, status: "active", mustChangePassword: false };
};

describe("AppShell", () => {
  it("receptionist sees 9 items and no Học phí", () => {
    asUser("receptionist");
    render(<AppShell><p>x</p></AppShell>);
    const nav = screen.getByRole("navigation", { name: "Menu chính" });
    const links = within(nav).getAllByRole("link");
    expect(links).toHaveLength(9);
    expect(within(nav).queryByText("Học phí")).toBeNull();
    expect(within(nav).getByText("Lương của tôi")).toBeTruthy();
    expect(within(nav).getByText("Tài khoản")).toBeTruthy();
  });

  it("marks the current page", () => {
    asUser("admin");
    pathname = "/hoc-bu";
    render(<AppShell><p>x</p></AppShell>);
    const nav = screen.getByRole("navigation", { name: "Menu chính" });
    expect(within(nav).getByRole("link", { name: /Học bù/ }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: /Tổng quan/ }).getAttribute("aria-current")).toBeNull();
    pathname = "/";
  });

  it("logout button calls logout", async () => {
    asUser("teacher");
    render(<AppShell><p>x</p></AppShell>);
    await userEvent.setup().click(screen.getByRole("button", { name: "Đăng xuất" }));
    expect(logout).toHaveBeenCalled();
  });

  it("bottom nav shows 4 items + Thêm when there are more than 5", async () => {
    asUser("admin");
    render(<AppShell><p>x</p></AppShell>);
    const bottom = screen.getByRole("navigation", { name: "Menu nhanh" });
    expect(within(bottom).getAllByRole("link")).toHaveLength(4);
    const more = within(bottom).getByRole("button", { name: /Thêm/ });
    await userEvent.setup().click(more);
    const sheet = screen.getByRole("dialog", { name: "Các mục khác" });
    expect(within(sheet).getAllByRole("link")).toHaveLength(6);
  });

  it("teacher bottom nav: 4 links + Thêm (Học bù, Tài khoản)", () => {
    asUser("teacher");
    render(<AppShell><p>x</p></AppShell>);
    const bottom = screen.getByRole("navigation", { name: "Menu nhanh" });
    expect(within(bottom).getAllByRole("link")).toHaveLength(4);
    expect(within(bottom).getByRole("button", { name: /Thêm/ })).toBeTruthy();
  });
});

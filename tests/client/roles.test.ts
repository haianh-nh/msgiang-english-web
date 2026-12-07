import { describe, expect, it } from "vitest";
import { canAccess, canTuition, navFor, roleLabel, ROUTES, type Role, type SessionUser } from "@/lib/client/roles";

const user = (...roles: Role[]): SessionUser => ({
  id: "u", name: "Test", phone: "0900000000", email: "", roles, status: "active", mustChangePassword: false,
});

const FULL = ["overview", "classes", "schedule", "homework", "evaluation", "teachers", "tuition", "makeup", "payroll", "settings"];

describe("navFor (matches navItems() of the old app)", () => {
  it("teacher", () => expect(navFor(user("teacher"))).toEqual(["overview", "schedule", "homework", "evaluation", "makeup", "payroll", "settings"]));
  it("ta", () => expect(navFor(user("ta"))).toEqual(["overview", "schedule", "homework", "evaluation", "makeup", "payroll", "settings"]));
  it("teacher + manager", () => expect(navFor(user("teacher", "manager"))).toEqual(FULL));
  it("receptionist", () =>
    expect(navFor(user("receptionist"))).toEqual(["overview", "classes", "schedule", "homework", "evaluation", "teachers", "makeup", "payroll", "settings"]));
  it("manager", () => expect(navFor(user("manager"))).toEqual(FULL));
  it("admin", () => expect(navFor(user("admin"))).toEqual(FULL));
  it("admin who also teaches keeps the admin menu", () => expect(navFor(user("admin", "teacher"))).toEqual(FULL));
});

describe("settings label", () => {
  it("is Cài đặt for admin", () => expect(ROUTES.settings.labelFor(user("admin"))).toBe("Cài đặt"));
  it("is Tài khoản for others", () => expect(ROUTES.settings.labelFor(user("receptionist"))).toBe("Tài khoản"));
});

describe("canTuition", () => {
  it("admin", () => expect(canTuition(user("admin"))).toBe(true));
  it("manager", () => expect(canTuition(user("teacher", "manager"))).toBe(true));
  it("receptionist + teacher", () => expect(canTuition(user("receptionist", "teacher"))).toBe(false));
  it("teacher", () => expect(canTuition(user("teacher"))).toBe(false));
});

describe("canAccess", () => {
  it("receptionist cannot open tuition", () => expect(canAccess(user("receptionist"), "tuition")).toBe(false));
  it("teacher cannot open classes", () => expect(canAccess(user("teacher"), "classes")).toBe(false));
  it("teacher can open makeup", () => expect(canAccess(user("teacher"), "makeup")).toBe(true));
});

describe("roleLabel", () => {
  it.each([
    [["admin"], "Admin"],
    [["teacher", "manager"], "Quản lí kiêm giáo viên"],
    [["receptionist"], "Lễ tân"],
    [["ta"], "TA / Trợ giảng"],
    [["teacher"], "Giáo viên"],
  ] as [Role[], string][])("%j → %s", (roles, label) => expect(roleLabel(user(...roles))).toBe(label));
});

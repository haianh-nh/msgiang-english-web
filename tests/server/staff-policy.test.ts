import { describe, expect, it } from "vitest";
import { canTouchAccount, grantableRoles, nextRoles, rolesFromLegacy, selfEditProblem, tempPassword } from "@/lib/server/staff-policy";

const admin = { roles: ["admin"] }, manager = { roles: ["teacher", "manager"] }, reception = { roles: ["receptionist"] };

describe("staff policy", () => {
  it("only an Admin may change Admin / Quản lí / Lễ tân accounts", () => {
    expect(canTouchAccount(reception, ["admin"])).toBe(false);
    expect(canTouchAccount(manager, ["teacher", "manager"])).toBe(false);
    expect(canTouchAccount(manager, ["receptionist"])).toBe(false);
    expect(canTouchAccount(manager, ["teacher"])).toBe(true);
    expect(canTouchAccount(admin, ["admin"])).toBe(true);
  });
  it("non-admins grant teacher/TA only; roles they cannot grant are kept", () => {
    expect(grantableRoles(reception)).toEqual(["teacher", "ta"]);
    expect(nextRoles(reception, ["teacher"], ["manager", "ta"])).toEqual(["ta"]);
    expect(nextRoles(manager, ["teacher", "manager"], ["ta"])).toEqual(["manager", "ta"]);
    expect(nextRoles(admin, ["teacher"], ["teacher", "manager"])).toEqual(["teacher", "manager"]);
  });
  it("an edit without roles keeps the current roles", () => {
    expect(nextRoles(admin, ["teacher", "manager"], undefined)).toEqual(["teacher", "manager"]);
    expect(rolesFromLegacy(undefined)).toBeUndefined();
    expect(rolesFromLegacy("manager")).toEqual(["teacher", "manager"]);
  });
  it("cannot lock yourself out", () => {
    expect(selfEditProblem("u1", "u1", ["teacher"], "active", admin)).toMatch(/Admin/);
    expect(selfEditProblem("u1", "u1", ["admin"], "inactive", admin)).toMatch(/khóa/);
    expect(selfEditProblem("u1", "u2", ["teacher"], "inactive", admin)).toBe("");
  });
  it("temporary passwords are 6 digits", () => {
    expect(tempPassword()).toMatch(/^\d{6}$/);
  });
});

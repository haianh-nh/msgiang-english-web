import { describe, expect, it } from "vitest";
import { resolveAccess } from "@/lib/server/guard";
import type { Role, SessionUser } from "@/lib/client/roles";

const user = (roles: Role[], mustChangePassword = false): SessionUser => ({
  id: "u", name: "T", phone: "09", email: "", roles, status: "active", mustChangePassword,
});

describe("resolveAccess", () => {
  it("guest → login with next", () => expect(resolveAccess(null, "tuition")).toEqual({ redirect: "/login?next=%2Fhoc-phi" }));
  it("guest on home → login without next", () => expect(resolveAccess(null, "overview")).toEqual({ redirect: "/login" }));
  it("receptionist on tuition → home", () => expect(resolveAccess(user(["receptionist"]), "tuition")).toEqual({ redirect: "/" }));
  it("teacher on classes → home", () => expect(resolveAccess(user(["teacher"]), "classes")).toEqual({ redirect: "/" }));
  it("must change password → change page", () =>
    expect(resolveAccess(user(["admin"], true), "overview")).toEqual({ redirect: "/doi-mat-khau" }));
  it("admin on tuition → ok", () => expect(resolveAccess(user(["admin"]), "tuition")).toEqual({ ok: true }));
});

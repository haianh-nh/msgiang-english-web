import { describe, expect, it } from "vitest";
import { assignments, canEdit, choicesFor, filterTeachers, primaryRole, type Teacher } from "@/features/teachers/derive";

const t = (o: Partial<Teacher>): Teacher => ({ id: "t", userId: "u", name: "A", phone: "", email: "", roles: ["teacher"], status: "active", mustChangePassword: false, note: "", ...o });
const admin = { roles: ["admin"] } as any, reception = { roles: ["receptionist"] } as any;

describe("teachers derive", () => {
  it("primary role", () => {
    expect(primaryRole(["teacher", "manager"])).toBe("manager");
    expect(primaryRole(["ta"])).toBe("ta");
    expect(primaryRole(["teacher", "ta"])).toBe("teacher");
  });
  it("non-admins cannot edit privileged accounts nor grant privileged roles", () => {
    expect(canEdit(reception, t({ roles: ["admin"] }))).toBe(false);
    expect(canEdit(reception, t({}))).toBe(true);
    expect(canEdit(admin, t({ roles: ["admin"] }))).toBe(true);
    expect(choicesFor(reception).map((c) => c.value)).toEqual(["teacher", "ta"]);
    expect(choicesFor(admin)).toHaveLength(5);
  });
  it("lists active classes per teacher, skipping ended ones", () => {
    const m = assignments([
      { id: "c2", name: "B", teacherId: "t1", taId: "t2" },
      { id: "c1", name: "A", teacherId: "t1" },
      { id: "c3", name: "C", teacherId: "t1", status: "ended" },
    ]);
    expect(m.get("t1")!.map((a) => a.name)).toEqual(["A", "B"]);
    expect(m.get("t2")).toEqual([{ id: "c2", name: "B", as: "TA" }]);
  });
  it("filters accent-insensitively and puts inactive last", () => {
    const list = [t({ id: "1", name: "Đặng Thu", status: "inactive" }), t({ id: "2", name: "Lan" }), t({ id: "3", name: "Dũng" })];
    expect(filterTeachers(list, { q: "dang", role: "", status: "" }).map((x) => x.id)).toEqual(["1"]);
    expect(filterTeachers(list, { q: "", role: "", status: "" }).map((x) => x.id)).toEqual(["3", "2", "1"]);
    expect(filterTeachers(list, { q: "", role: "", status: "inactive" }).map((x) => x.id)).toEqual(["1"]);
  });
});

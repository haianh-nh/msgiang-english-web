import type { Role, SessionUser } from "@/lib/client/roles";

export type Teacher = { id: string; userId: string; name: string; phone: string; email: string; roles: string[]; status: string; mustChangePassword: boolean; note: string };
export type ClassLite = { id: string; name: string; status?: string; teacherId?: string | null; taId?: string | null };
export type RoleChoice = "teacher" | "ta" | "manager" | "receptionist" | "admin";

export const ROLE_CHOICES: { value: RoleChoice; label: string; roles: Role[]; adminOnly: boolean }[] = [
  { value: "teacher", label: "Giáo viên", roles: ["teacher"], adminOnly: false },
  { value: "ta", label: "TA / Trợ giảng", roles: ["ta"], adminOnly: false },
  { value: "manager", label: "Quản lí kiêm giáo viên", roles: ["teacher", "manager"], adminOnly: true },
  { value: "receptionist", label: "Lễ tân", roles: ["receptionist"], adminOnly: true },
  { value: "admin", label: "Admin", roles: ["admin"], adminOnly: true },
];

const has = (roles: string[], r: string) => roles.includes(r);
export const isAdminUser = (u: SessionUser | null | undefined) => !!u?.roles?.includes("admin");
export const isPrivileged = (roles: string[]) => ["admin", "manager", "receptionist"].some((r) => roles.includes(r));

export function primaryRole(roles: string[]): RoleChoice {
  if (has(roles, "admin")) return "admin";
  if (has(roles, "manager")) return "manager";
  if (has(roles, "receptionist")) return "receptionist";
  if (has(roles, "ta") && !has(roles, "teacher")) return "ta";
  return "teacher";
}
export const roleText = (roles: string[]) => ROLE_CHOICES.find((c) => c.value === primaryRole(roles))!.label;

/** Same rule as canTouchAccount on the server: non-admins only manage plain teacher/TA accounts. */
export const canEdit = (actor: SessionUser | null | undefined, t: Teacher) => isAdminUser(actor) || !isPrivileged(t.roles);
export const choicesFor = (actor: SessionUser | null | undefined) => ROLE_CHOICES.filter((c) => !c.adminOnly || isAdminUser(actor));

export type Assignment = { id: string; name: string; as: "GV" | "TA" };
export function assignments(classes: ClassLite[]): Map<string, Assignment[]> {
  const out = new Map<string, Assignment[]>();
  const push = (id: string | null | undefined, a: Assignment) => {
    if (!id) return;
    out.set(id, [...(out.get(id) || []), a]);
  };
  for (const c of classes) {
    if (String(c.status || "active").toLowerCase() === "ended") continue;
    push(c.teacherId, { id: c.id, name: c.name, as: "GV" });
    push(c.taId, { id: c.id, name: c.name, as: "TA" });
  }
  for (const list of out.values()) list.sort((a, b) => a.name.localeCompare(b.name, "vi"));
  return out;
}

export type Filters = { q: string; role: "" | RoleChoice; status: "" | "active" | "inactive" };
const fold = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
export function filterTeachers(list: Teacher[], f: Filters) {
  const q = fold(f.q.trim());
  return list
    .filter((t) => (!q || fold(`${t.name} ${t.phone} ${t.email}`).includes(q)) && (!f.role || primaryRole(t.roles) === f.role) && (!f.status || (t.status === "inactive" ? "inactive" : "active") === f.status))
    .sort((a, b) => Number(a.status === "inactive") - Number(b.status === "inactive") || a.name.localeCompare(b.name, "vi"));
}

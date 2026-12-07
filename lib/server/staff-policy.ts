// Who may change which staff account. Before this, Lễ tân / Quản lí could reset an Admin's
// password (and read the temporary one), take over an Admin's phone through "create teacher",
// or strip roles by editing a teacher without sending roles.
import crypto from "crypto";

export type Role = "admin" | "manager" | "receptionist" | "teacher" | "ta";
const PRIVILEGED: Role[] = ["admin", "manager", "receptionist"];
const rolesOf = (u: any): string[] => (Array.isArray(u?.roles) ? u.roles : []);
export const isAdmin = (u: any) => rolesOf(u).includes("admin");

/** Roles the actor may hand out. Only an Admin can give or take Admin/Quản lí/Lễ tân. */
export const grantableRoles = (actor: any): Role[] => (isAdmin(actor) ? ["admin", "manager", "receptionist", "teacher", "ta"] : ["teacher", "ta"]);

/** Non-admins may only change accounts that are purely teacher/TA. */
export function canTouchAccount(actor: any, targetRoles: string[]) {
  if (isAdmin(actor)) return true;
  return !targetRoles.some((r) => PRIVILEGED.includes(r as Role));
}

/**
 * Roles after an edit. Missing request keeps the current roles (an edit without roles used
 * to reset the account to "teacher"). Roles the actor may not grant are neither added nor removed.
 */
export function nextRoles(actor: any, current: string[], requested: unknown): string[] {
  if (requested === undefined || requested === null) return current.length ? [...current] : ["teacher"];
  const allowed = new Set<string>(grantableRoles(actor));
  const asked = (Array.isArray(requested) ? requested : [requested]).map(String);
  const kept = current.filter((r) => !allowed.has(r));
  const out = Array.from(new Set([...kept, ...asked.filter((r) => allowed.has(r))]));
  if (!out.some((r) => ["admin", "manager", "receptionist", "teacher", "ta"].includes(r))) out.push("teacher");
  return out;
}

/** Old single "role" field from the old screen → roles. */
export function rolesFromLegacy(role: unknown): string[] | undefined {
  if (role === undefined || role === null || role === "") return undefined;
  const r = String(role);
  if (r === "manager") return ["teacher", "manager"];
  if (r === "admin") return ["admin"];
  if (r === "ta") return ["ta"];
  return ["teacher"];
}

/** Guards against locking yourself out. Returns an error message or "". */
export function selfEditProblem(actorId: string, targetUserId: string, roles: string[], status: string, actor: any) {
  if (actorId !== targetUserId) return "";
  if (status !== "active") return "Không thể tự khóa tài khoản đang đăng nhập.";
  if (isAdmin(actor) && !roles.includes("admin")) return "Không thể tự bỏ quyền Admin của chính mình.";
  return "";
}

export const tempPassword = () => String(crypto.randomInt(100000, 1000000));

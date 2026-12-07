import "server-only";
import { isMonthClosed, vnMonth } from "@/lib/server/staff-pay";

export const isAdmin = (u: any) => Array.isArray(u?.roles) && u.roles.includes("admin");
export const validMonth = (m: unknown) => typeof m === "string" && /^\d{4}-\d{2}$/.test(m) && m >= "2026-11";
/** A month can be closed once it is over (Vietnam time). */
export const monthOver = (m: string) => m < vnMonth(0);
export { isMonthClosed };

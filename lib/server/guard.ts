import { canAccess, ROUTES, type RouteKey, type SessionUser } from "@/lib/client/roles";

export type Access = { ok: true } | { redirect: string };

/** Decide whether a user may open a page, and where to send them if not. */
export function resolveAccess(user: SessionUser | null, key: RouteKey): Access {
  const href = ROUTES[key].href;
  if (!user) return { redirect: href === "/" ? "/login" : "/login?next=" + encodeURIComponent(href) };
  if (user.mustChangePassword) return { redirect: "/doi-mat-khau" };
  if (!canAccess(user, key)) return { redirect: "/" };
  return { ok: true };
}

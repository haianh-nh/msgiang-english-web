import "server-only";
import { redirect } from "next/navigation";
import { currentUser, sanitizeUser } from "@/lib/auth";
import type { RouteKey, SessionUser } from "@/lib/client/roles";
import { resolveAccess } from "./guard";

/** The signed-in user in the shape the client uses, or null. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const raw = await currentUser();
  return (sanitizeUser(raw) as SessionUser | null) ?? null;
}

/** Call first in every page of the app: redirects unless the user may open `key`. */
export async function requirePage(key: RouteKey): Promise<SessionUser> {
  const user = await getSessionUser();
  const access = resolveAccess(user, key);
  if ("redirect" in access) redirect(access.redirect);
  return user as SessionUser;
}

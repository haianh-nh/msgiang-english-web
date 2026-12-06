"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { apiPost } from "./api";
import type { SessionUser } from "./roles";

type SessionValue = { user: SessionUser; logout: () => Promise<void> };

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ user, children }: { user: SessionUser; children: ReactNode }) {
  const logout = useCallback(async () => {
    try {
      await apiPost("/api/auth/logout");
    } finally {
      window.location.assign("/login");
    }
  }, []);
  const value = useMemo(() => ({ user, logout }), [user, logout]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const v = useContext(SessionContext);
  if (!v) throw new Error("useSession must be used inside <SessionProvider>");
  return v;
}

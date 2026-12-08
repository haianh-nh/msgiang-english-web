"use client";

import { useCallback, useRef, useState } from "react";
import { ApiError } from "./api";

/** One in-flight action at a time; keeps the server's error message for display. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ref = useRef(false);
  /** Resolves true when fn succeeded, false when it failed or another action was running. */
  const run = useCallback(async (fn: () => Promise<unknown>, fallback = "Không thực hiện được, thử lại."): Promise<boolean> => {
    if (ref.current) return false;
    ref.current = true;
    setBusy(true);
    setError("");
    try {
      await fn();
      return true;
    } catch (e) {
      // Server messages, and our own form checks (plain `new Error("Nhập …")`), are shown as is;
      // anything else (network failure, a bug) gets the fallback text.
      const own = e instanceof Error && e.constructor === Error && !!e.message;
      setError(e instanceof ApiError || own ? (e as Error).message : fallback);
      return false;
    } finally {
      ref.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

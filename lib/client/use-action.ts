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
      setError(e instanceof ApiError ? e.message : fallback);
      return false;
    } finally {
      ref.current = false;
      setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

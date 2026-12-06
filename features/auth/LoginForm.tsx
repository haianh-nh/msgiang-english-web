"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui";
import { apiPost, ApiError } from "@/lib/client/api";
import s from "./auth.module.css";

/** Only allow same-site paths as a post-login destination. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}

export function LoginForm({ next }: { next: string | null }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const phone = String(form.get("phone") || "").trim();
    const password = String(form.get("password") || "");
    if (!phone || !password) {
      setError("Nhập số điện thoại và mật khẩu");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await apiPost<{ user?: { mustChangePassword?: boolean } }>("/api/auth/login", { phone, password });
      window.location.assign(res.user?.mustChangePassword ? "/doi-mat-khau" : safeNext(next));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không đăng nhập được, thử lại sau.");
      setBusy(false);
    }
  }

  return (
    <form className={s.form} onSubmit={onSubmit} noValidate>
      <label className={s.label}>
        Số điện thoại / tài khoản
        <input
          className={s.input}
          name="phone"
          autoComplete="username"
          inputMode="tel"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Nhập số điện thoại"
        />
      </label>
      <label className={s.label}>
        Mật khẩu
        <input className={s.input} name="password" type="password" autoComplete="current-password" placeholder="Nhập mật khẩu" />
      </label>
      {error && <div className={s.error} role="alert">{error}</div>}
      <Button type="submit" block disabled={busy}>
        {busy ? "Đang đăng nhập…" : "Đăng nhập"}
      </Button>
    </form>
  );
}

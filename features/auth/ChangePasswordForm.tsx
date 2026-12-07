"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui";
import { apiPost, ApiError } from "@/lib/client/api";
import s from "./auth.module.css";

const MIN_LENGTH = 6; // same rule as /api/auth/change-password

export function ChangePasswordForm({ needCurrent = false, onDone }: { needCurrent?: boolean; onDone?: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = String(form.get("password") || "");
    const confirm = String(form.get("confirm") || "");
    const currentPassword = String(form.get("current") || "");
    if (needCurrent && !currentPassword) return setError("Nhập mật khẩu hiện tại");
    if (password.length < MIN_LENGTH) return setError("Mật khẩu mới tối thiểu 6 ký tự");
    if (password !== confirm) return setError("Hai mật khẩu không khớp");
    setError("");
    setBusy(true);
    try {
      await apiPost("/api/auth/change-password", { password, currentPassword });
      if (onDone) {
        (e.target as HTMLFormElement).reset();
        setBusy(false);
        onDone();
      } else window.location.assign("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không đổi được mật khẩu, thử lại sau.");
      setBusy(false);
    }
  }

  return (
    <form className={s.form} onSubmit={onSubmit} noValidate>
      {needCurrent && (
        <label className={s.label}>
          Mật khẩu hiện tại
          <input className={s.input} name="current" type="password" autoComplete="current-password" />
        </label>
      )}
      <label className={s.label}>
        Mật khẩu mới
        <input className={s.input} name="password" type="password" autoComplete="new-password" />
      </label>
      <label className={s.label}>
        Nhập lại mật khẩu mới
        <input className={s.input} name="confirm" type="password" autoComplete="new-password" />
      </label>
      {error && <div className={s.error} role="alert">{error}</div>}
      <Button type="submit" block disabled={busy}>
        {busy ? "Đang lưu…" : "Đổi mật khẩu"}
      </Button>
    </form>
  );
}

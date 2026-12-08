"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import s from "./dialog.module.css";

type Props = {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  /** While true the dialog cannot be closed (a save is in flight). */
  busy?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
  error?: string;
  footer?: ReactNode;
  children: ReactNode;
};

/** Modal dialog: bottom sheet on phones, Escape/backdrop close, focus on open. */
export function Dialog({ title, subtitle, onClose, busy, size = "md", error, footer, children }: Props) {
  const id = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Focus once when the dialog opens. Re-running this on every render (onClose is often a new
  // function) moved focus to the close button while typing, and the next space key closed the dialog.
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busyRef.current && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className={s.backdrop} onClick={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby={id} className={s.dialog} data-size={size} onClick={(e) => e.stopPropagation()}>
        <header className={s.head}>
          <div>
            <h2 id={id}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button ref={closeRef} type="button" className={s.close} onClick={onClose} disabled={busy} aria-label="Đóng">×</button>
        </header>
        <div className={s.body}>{children}</div>
        {error && <p className={s.error} role="alert">{error}</p>}
        {footer && <footer className={s.foot}>{footer}</footer>}
      </div>
    </div>
  );
}

/** Label + control stacked; use inside Dialog bodies and forms. */
export function Field({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return <label className={s.field} data-full={full || undefined}>{label}{children}</label>;
}
export const formGridClass = s.formGrid;
export const noticeClass = s.notice;
export const dangerClass = s.danger;

import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import s from "./ui.module.css";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost";
  block?: boolean;
  size?: "md" | "sm";
};

export function Button({ variant = "primary", block, size = "md", className, ...rest }: ButtonProps) {
  return <button className={cx(s.btn, s[variant], block && s.block, size === "sm" && s.small, className)} {...rest} />;
}

type CardProps = { title: string; icon?: string; href?: string; more?: string; children: ReactNode; className?: string };

export function Card({ title, icon, href, more, children, className }: CardProps) {
  const head = (
    <div className={s.cardHead}>
      {icon && <span className={s.cardIcon} aria-hidden>{icon}</span>}
      <h2 className={s.cardTitle}>{title}</h2>
      {href && <span className={s.cardMore}>{more ?? "Xem"} →</span>}
    </div>
  );
  if (href) {
    return (
      <Link href={href} className={cx(s.card, className)}>
        {head}
        {children}
      </Link>
    );
  }
  return (
    <section className={cx(s.card, className)}>
      {head}
      {children}
    </section>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <p className={s.empty}>{text}</p>;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className={s.errorBox} role="alert">
      <span>{message}</span>
      {onRetry && (
        <Button
          variant="ghost"
          size="sm"
          type="button"
          onClick={(e) => {
            // Cards can be links; retrying must not navigate.
            e.preventDefault();
            e.stopPropagation();
            onRetry();
          }}
        >
          Thử lại
        </Button>
      )}
    </div>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className={s.skeleton} aria-busy="true" aria-label="Đang tải">
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className={s.skeletonLine} style={{ width: `${90 - i * 15}%` }} />
      ))}
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useSession } from "@/lib/client/session";
import { navFor, roleLabel, routeKeyForPath, ROUTES, type RouteKey, type SessionUser } from "@/lib/client/roles";
import s from "./shell.module.css";

const BOTTOM_MAX = 5;

function NavLink({ k, user, active, compact, onClick }: { k: RouteKey; user: SessionUser; active: boolean; compact?: boolean; onClick?: () => void }) {
  const r = ROUTES[k];
  return (
    <Link
      href={r.href}
      className={compact ? s.bottomLink : s.navLink}
      aria-current={active ? "page" : undefined}
      onClick={onClick}
    >
      <span className={s.navIcon} aria-hidden>{r.icon}</span>
      <span className={s.navLabel}>{compact && r.short !== r.label ? r.short : r.labelFor(user)}</span>
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useSession();
  const pathname = usePathname() || "/";
  const current = routeKeyForPath(pathname);
  const items = navFor(user);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => setMoreOpen(false), [pathname]);

  const bottom = items.length > BOTTOM_MAX ? items.slice(0, BOTTOM_MAX - 1) : items;
  const overflow = items.length > BOTTOM_MAX ? items.slice(BOTTOM_MAX - 1) : [];
  const overflowActive = overflow.includes(current as RouteKey);

  return (
    <div className={s.app}>
      <aside className={s.sidebar}>
        <Link href="/" className={s.logo}>
          <img src="/v15/assets/logo-msgiang.webp" width={640} height={307} alt="Ms.Giang English" />
        </Link>
        <div className={s.roleChip}>{roleLabel(user)}</div>
        <nav aria-label="Menu chính" className={s.nav}>
          {items.map((k) => <NavLink key={k} k={k} user={user} active={k === current} />)}
        </nav>
      </aside>

      <div className={s.main}>
        <header className={s.topbar}>
          <Link href="/" className={s.mobileBrand}>Ms.Giang English</Link>
          <div className={s.userBox}>
            <span className={s.userName}>{user.name}</span>
            <button type="button" className={s.logout} onClick={() => logout()}>Đăng xuất</button>
          </div>
        </header>
        <main className={s.content}>{children}</main>
      </div>

      <nav aria-label="Menu nhanh" className={s.bottomNav}>
        {bottom.map((k) => <NavLink key={k} k={k} user={user} active={k === current} compact />)}
        {overflow.length > 0 && (
          <button
            type="button"
            className={s.bottomLink}
            aria-expanded={moreOpen}
            aria-current={overflowActive ? "page" : undefined}
            onClick={() => setMoreOpen((v) => !v)}
          >
            <span className={s.navIcon} aria-hidden>☰</span>
            <span className={s.navLabel}>Thêm</span>
          </button>
        )}
      </nav>

      {moreOpen && (
        <>
          <div className={s.sheetBackdrop} onClick={() => setMoreOpen(false)} />
          <div role="dialog" aria-label="Các mục khác" className={s.sheet}>
            {overflow.map((k) => (
              <NavLink key={k} k={k} user={user} active={k === current} onClick={() => setMoreOpen(false)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

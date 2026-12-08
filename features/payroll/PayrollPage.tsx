"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { swrFetcher } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { blockers, dm, hours, monthText, STATUS_TEXT, vnd, type PayrollRow } from "./derive";
import { PaySteps, Payslip, PayslipDialog, ReimbursementPanel, ReimbursementsButton } from "./PayrollExtras";
import s from "./payroll.module.css";

type MonthData = { month: string; rows: PayrollRow[]; noCard?: { userId: string; name: string }[]; pendingReimbursements?: number };

const FIRST_MONTH = "2026-11";
export const shiftMonth = (m: string, n: number) => {
  const d = new Date(`${m}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
};
const thisMonth = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);

export function PayrollPage({ initialMonth }: { initialMonth: string }) {
  const { user } = useSession();
  const admin = !!user?.roles?.includes("admin");
  const [month, setMonth] = useState(initialMonth);
  const [flash, setFlash] = useState("");
  const q = useSWR<MonthData>(`/api/payroll?month=${month}`, swrFetcher as any);
  const rows = q.data?.rows || [];
  const done = (m: string) => { setFlash(m); q.mutate(); };
  const now = thisMonth();

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>{admin ? "Lương nhân viên" : "Lương của tôi"}</h1>
          <p className={s.monthLabel}>Tháng {monthText(month)}</p>
        </div>
        <div className={s.monthNav}>
          <Button variant="ghost" size="sm" type="button" onClick={() => setMonth(shiftMonth(month, -1))} disabled={month <= FIRST_MONTH}>‹ Tháng trước</Button>
          <Button variant="ghost" size="sm" type="button" onClick={() => setMonth(now)} disabled={month === now}>Tháng này</Button>
          <Button variant="ghost" size="sm" type="button" onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= now}>Tháng sau ›</Button>
          {admin && <ReimbursementsButton month={month} onChanged={done} />}
        </div>
      </header>
      {flash && <p className={s.flash} role="status">{flash}</p>}

      {q.error ? <ErrorState message={(q.error as Error).message} onRetry={() => q.mutate()} />
        : !q.data ? <Skeleton lines={4} />
        : admin ? <AdminTable rows={rows} noCard={q.data.noCard || []} month={month} onDone={done} />
        : <MyPay row={rows[0] || null} month={month} onChanged={done} />}
    </div>
  );
}

const initials = (name: string) => name.replace(/^(ms\.?|mr\.?|cô|thầy)\s+/i, "").trim().charAt(0).toUpperCase() || "?";

function AdminTable({ rows, noCard, month, onDone }: { rows: PayrollRow[]; noCard: { userId: string; name: string }[]; month: string; onDone: (m: string) => void }) {
  const [slip, setSlip] = useState<string | null>(null);
  const total = rows.reduce((n, r) => n + (r.line.missingRate ? 0 : r.line.total), 0);
  const count = { paid: rows.filter((r) => r.status === "paid").length, closed: rows.filter((r) => r.status === "closed").length };
  const open = rows.length - count.paid - count.closed;
  const current = rows.find((r) => r.teacherId === slip) || null;
  if (!rows.length && !noCard.length) return <EmptyState text="Chưa có nhân viên nào." />;
  const pct = (n: number) => `${rows.length ? (n / rows.length) * 100 : 0}%`;
  return (
    <>
      <section className={s.overview} aria-label="Tổng quan tháng">
        <dl style={{ margin: 0 }}>
          <dt>Tổng lương tháng {monthText(month)}</dt>
          <dd>{vnd(total)}</dd>
        </dl>
        <div className={s.progress}>
          <div className={s.bar} role="img" aria-label={`Đã chuyển ${count.paid} trên ${rows.length} người`}>
            <span data-s="paid" style={{ width: pct(count.paid) }} />
            <span data-s="closed" style={{ width: pct(count.closed) }} />
          </div>
          <ul className={s.legend}>
            <li data-s="paid">Đã chuyển {count.paid}/{rows.length}</li>
            <li data-s="closed">Đã chốt {count.closed}</li>
            <li>Đang tính {open}</li>
          </ul>
        </div>
      </section>

      <section className={s.list} aria-label="Lương từng người">
        <div className={s.listHead} aria-hidden>
          <span>Nhân viên</span><span className={s.num}>Giờ dạy</span><span className={s.num}>Thực nhận</span><span>Trạng thái</span><span />
        </div>
        {rows.map((r) => {
          const l = r.line;
          const warn = r.status === "open" ? blockers(l) : [];
          return (
            <div className={s.person} key={r.teacherId}>
              <div className={s.who}>
                <span className={s.avatar} aria-hidden>{initials(r.name)}</span>
                <div style={{ minWidth: 0 }}>
                  <b>{r.name}</b>
                  <small>{l.rate ? `${l.payType === "fixed" ? "Lương cứng" : "Theo giờ"}, lớp chính ${vnd(l.rate.hourlyRate)}/giờ` : "Chưa có mức lương"}</small>
                </div>
              </div>
              <span className={s.num}>{hours(l.hours)}</span>
              <span className={s.amount}>{l.missingRate ? "—" : vnd(l.total)}</span>
              <div className={s.state}>
                <span className={s.badge} data-tone={r.status}>{STATUS_TEXT[r.status]}{r.status === "paid" && r.paidAt ? ` ${dm(r.paidAt.slice(0, 10))}` : ""}</span>
                {warn.length > 0 && <small>{warn.join(", ")}</small>}
              </div>
              <div><Button size="sm" variant={r.status === "open" ? "ghost" : "primary"} type="button" onClick={() => setSlip(r.teacherId)} aria-label={`Chi tiết lương ${r.name}`}>Chi tiết</Button></div>
            </div>
          );
        })}
        {noCard.map((u) => (
          <div className={`${s.person} ${s.noCard}`} key={u.userId}>
            <div className={s.who}>
              <span className={s.avatar} aria-hidden>{initials(u.name)}</span>
              <div style={{ minWidth: 0 }}><b>{u.name}</b><small>Chưa có hồ sơ lương</small></div>
            </div>
            <span />
            <span className={s.amount}>—</span>
            <div className={s.state}><span className={s.badge} data-tone="warn">Chưa có mức lương</span></div>
            <div><Link href="/nhan-vien" className={s.sub}>Nhập ở trang Nhân viên</Link></div>
          </div>
        ))}
      </section>
      <p className={s.sub}>Mức lương và tài khoản ngân hàng sửa ở trang <Link href="/nhan-vien">Nhân viên</Link>.</p>
      {current && <PayslipDialog row={current} month={month} onClose={() => setSlip(null)} onDone={onDone} />}
    </>
  );
}

function MyPay({ row, month, onChanged }: { row: PayrollRow | null; month: string; onChanged: (m: string) => void }) {
  return (
    <div className={s.mine}>
      <div>
        {!row ? <EmptyState text="Chưa có thông tin lương của bạn. Hãy báo Admin nhập mức lương." />
          : <>
            {row.line.missingRate && <p className={s.notice} style={{ marginBottom: 12 }}>Admin chưa nhập mức lương của bạn, nên chưa tính được tiền.</p>}
            <Payslip row={row} month={month} />
          </>}
      </div>
      <aside className={s.side}>
        {row && (
          <section className={s.card} aria-label="Trạng thái">
            <h2>Lương tháng {monthText(month)}</h2>
            <PaySteps row={row} />
          </section>
        )}
        <ReimbursementPanel month={month} onChanged={onChanged} />
      </aside>
    </div>
  );
}

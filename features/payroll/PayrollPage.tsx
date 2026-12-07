"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { swrFetcher } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { blockers, dm, hours, monthText, STATUS_TEXT, vnd, type PayrollRow } from "./derive";
import { Payslip, PayslipDialog, ReimbursementPanel, ReimbursementsButton } from "./PayrollExtras";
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
          {admin && <ReimbursementsButton onChanged={done} />}
        </div>
      </header>
      {flash && <p className={s.flash} role="status">{flash}</p>}

      {!admin && <ReimbursementPanel admin={false} month={month} onChanged={done} />}

      {q.error ? <ErrorState message={(q.error as Error).message} onRetry={() => q.mutate()} />
        : !q.data ? <Skeleton lines={4} />
        : admin ? <AdminTable rows={rows} noCard={q.data.noCard || []} month={month} onDone={done} />
        : rows.length ? <MyPay row={rows[0]} month={month} />
        : <EmptyState text="Chưa có thông tin lương của bạn. Hãy báo Admin." />}
    </div>
  );
}

function AdminTable({ rows, noCard, month, onDone }: { rows: PayrollRow[]; noCard: { userId: string; name: string }[]; month: string; onDone: (m: string) => void }) {
  const [slip, setSlip] = useState<string | null>(null);
  const total = rows.reduce((n, r) => n + (r.line.missingRate ? 0 : r.line.total), 0);
  const paid = rows.filter((r) => r.status === "paid").length;
  const current = rows.find((r) => r.teacherId === slip) || null;
  if (!rows.length && !noCard.length) return <EmptyState text="Chưa có nhân viên nào." />;
  return (
    <>
      <div className={s.totals}>
        <div className={s.stat}><b>{vnd(total)}</b><span>Tổng lương tháng</span></div>
        <div className={s.stat}><b>{rows.length}</b><span>Nhân viên</span></div>
        <div className={s.stat}><b>{paid}/{rows.length}</b><span>Đã chuyển</span></div>
      </div>
      <div className={s.wrap}>
        <table className={s.table}>
          <thead>
            <tr><th>Nhân viên</th><th className={s.num}>Giờ dạy</th><th className={s.num}>Lương cứng</th><th className={s.num} title="Tiền theo giờ dạy, dạy thay, dạy thêm; số âm là bị trừ">Tiền giờ</th><th className={s.num}>Phạt</th><th className={s.num}>Ứng tiền</th><th className={s.num}>Điều chỉnh</th><th className={s.num}>Tổng</th><th>Trạng thái</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const l = r.line;
              const lessonPay = l.items.filter((i) => i.type !== "late").reduce((n, i) => n + i.amount, 0);
              return (
                <tr key={r.teacherId}>
                  <td><b>{r.name}</b>{l.rate && <small>{l.payType === "fixed" ? "Lương cứng" : "Theo giờ"} · {vnd(l.rate.hourlyRate)}/giờ</small>}</td>
                  <td className={s.num}>{hours(l.hours)}</td>
                  <td className={s.num}>{l.base ? vnd(l.base) : "—"}</td>
                  <td className={s.num}>{l.missingRate ? "—" : vnd(lessonPay)}</td>
                  <td className={`${s.num} ${l.penalties ? s.neg : ""}`}>{l.penalties ? vnd(-l.penalties) : "—"}</td>
                  <td className={s.num}>{l.reimbursements ? vnd(l.reimbursements) : "—"}</td>
                  <td className={s.num}>{l.adjustments ? vnd(l.adjustments) : "—"}</td>
                  <td className={s.num}><b>{l.missingRate ? "—" : vnd(l.total)}</b></td>
                  <td>
                    <span className={s.badge} data-tone={r.status}>{STATUS_TEXT[r.status]}{r.status === "paid" && r.paidAt ? ` ${dm(r.paidAt.slice(0, 10))}` : ""}</span>
                    {r.status === "open" && blockers(l).map((w) => <span key={w} className={s.badge} data-tone="warn" style={{ marginLeft: 4 }}>{w}</span>)}
                  </td>
                  <td><Button size="sm" type="button" onClick={() => setSlip(r.teacherId)}>Chi tiết</Button></td>
                </tr>
              );
            })}
            {noCard.map((u) => (
              <tr key={u.userId}>
                <td><b>{u.name}</b><small>Chưa có hồ sơ lương</small></td>
                <td colSpan={7} className={s.sub}>Nhập mức lương ở trang <Link href="/giao-vien">Giáo viên</Link> (Sửa nhân viên → Lương &amp; ngân hàng).</td>
                <td><span className={s.badge} data-tone="warn">Chưa có mức lương</span></td>
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={s.sub}>Mức lương và tài khoản ngân hàng sửa ở trang <Link href="/giao-vien">Giáo viên</Link>.</p>
      {current && <PayslipDialog row={current} month={month} onClose={() => setSlip(null)} onDone={onDone} />}
    </>
  );
}

function MyPay({ row, month }: { row: PayrollRow; month: string }) {
  return (
    <section className={s.card} aria-label="Lương tháng">
      <div className={s.totals}>
        <div className={s.stat}><b>{STATUS_TEXT[row.status]}</b><span>{row.paidAt ? `Chuyển ngày ${dm(row.paidAt.slice(0, 10))}` : "Trạng thái"}</span></div>
      </div>
      {row.line.missingRate && <p className={s.notice}>Admin chưa nhập mức lương của bạn.</p>}
      <Payslip row={row} month={month} />
    </section>
  );
}

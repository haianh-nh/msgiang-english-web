"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Button, ErrorState, Skeleton } from "@/components/ui";
import { swrFetcher } from "@/lib/client/api";
import { money, monthLabel } from "./derive";
import s from "./tuition.module.css";

type Line = {
  monthKey: string; students: number; charges: number; tuition: number; adjustments: number; materials: number; credits: number;
  collected: number; outstanding: number; paidStudents: number; sentStudents: number; tracked: boolean;
};
type YearData = { year: string; currentMonth: string; months: Line[] };

const KEYS = ["charges", "tuition", "adjustments", "materials", "credits", "collected", "outstanding"] as const;

export function TuitionYearPage({ today }: { today: string }) {
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const q = useSWR<YearData>(`/api/tuition/year?year=${year}`, swrFetcher as any, { keepPreviousData: true });
  const data = q.data && q.data.year === String(year) ? q.data : undefined;
  const lines = data?.months || [];
  const sum = Object.fromEntries(KEYS.map((k) => [k, lines.reduce((n, l) => n + l[k], 0)])) as Record<(typeof KEYS)[number], number>;
  // Same rule as old debt: a month nobody marked paid is not followed up, so its unpaid part is not counted.
  sum.outstanding = lines.filter((l) => l.tracked).reduce((n, l) => n + l.outstanding, 0);
  const untracked = lines.filter((l) => !l.tracked && l.charges > 0 && (!data || l.monthKey <= data.currentMonth)).length;
  const rate = sum.charges ? Math.round((sum.collected / sum.charges) * 100) : 0;
  const maxCharge = Math.max(1, ...lines.map((l) => l.charges));

  return (
    <div className={s.page}>
      <Link href="/hoc-phi" className={s.back}>‹ Học phí theo tháng</Link>
      <header className={s.head}>
        <div>
          <h1>Tổng học phí năm {year}</h1>
          <p className={s.sub}>Mỗi tháng tính khoản của chính tháng đó (không cộng nợ cũ, để một khoản nợ không bị tính hai lần).</p>
        </div>
        <div className={s.monthNav}>
          <Button variant="ghost" size="sm" type="button" onClick={() => setYear(year - 1)} aria-label="Năm trước">‹</Button>
          <strong className={s.yearLabel}>{year}</strong>
          <Button variant="ghost" size="sm" type="button" onClick={() => setYear(year + 1)} aria-label="Năm sau">›</Button>
        </div>
      </header>

      {q.error ? <ErrorState message={"Không tải được tổng học phí: " + (q.error as Error).message} onRetry={() => q.mutate()} />
        : !data ? <Skeleton lines={8} />
        : (
          <>
            <div className={s.stats}>
              <div className={s.stat}><span>Phải thu cả năm</span><strong>{money(sum.charges)}</strong><small>học phí {money(sum.tuition)}</small></div>
              <div className={s.stat} data-tone="green"><span>Đã thu</span><strong>{money(sum.collected)}</strong><small>{rate}% số phải thu</small></div>
              <div className={s.stat} data-tone="red"><span>Chưa thu</span><strong>{money(sum.outstanding)}</strong><small>{untracked ? `không tính ${untracked} tháng chưa ai bấm “Đã nộp”` : "các tháng đã theo dõi"}</small></div>
              <div className={s.stat} data-tone="blue"><span>Phát sinh / Học liệu</span><strong>+{money(sum.adjustments + sum.materials)}</strong><small>−{money(sum.credits)} khấu trừ</small></div>
            </div>

            <div className={s.group}>
              <table className={`${s.table} ${s.yearTable}`}>
                <thead>
                  <tr>
                    <th>Tháng</th><th>Học sinh</th><th>Học phí</th><th>Phát sinh</th><th>Học liệu</th><th>Khấu trừ</th><th>Phải thu</th><th>Đã thu</th><th>Chưa thu</th><th>Đã nộp</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => {
                    const future = l.monthKey > data.currentMonth;
                    return (
                      <tr key={l.monthKey} aria-label={monthLabel(l.monthKey)} data-future={future || undefined} data-current={l.monthKey === data.currentMonth || undefined}>
                        <td data-label="Tháng">
                          <Link href={`/hoc-phi?month=${l.monthKey}`}><b>{monthLabel(l.monthKey)}</b></Link>
                          {future && <small>dự kiến</small>}
                          <span className={s.bar} style={{ width: `${Math.round((l.charges / maxCharge) * 100)}%` }} aria-hidden>
                            <span style={{ width: l.charges ? `${Math.round((l.collected / l.charges) * 100)}%` : 0 }} />
                          </span>
                        </td>
                        <td data-label="Học sinh">{l.students}</td>
                        <td data-label="Học phí">{money(l.tuition)}</td>
                        <td data-label="Phát sinh">{money(l.adjustments)}</td>
                        <td data-label="Học liệu">{money(l.materials)}</td>
                        <td data-label="Khấu trừ">{l.credits ? `−${money(l.credits)}` : "0đ"}</td>
                        <td data-label="Phải thu"><b>{money(l.charges)}</b></td>
                        <td data-label="Đã thu" className={s.good}>{money(l.collected)}</td>
                        <td data-label="Chưa thu" className={l.outstanding && l.tracked && !future ? s.debt : undefined}>
                          {l.tracked || future || !l.charges ? money(l.outstanding) : <span className={s.muted}>chưa theo dõi</span>}
                        </td>
                        <td data-label="Đã nộp">{l.paidStudents}/{l.students}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr aria-label="Cả năm">
                    <td data-label="Tháng"><b>Cả năm</b></td>
                    <td data-label="Học sinh">—</td>
                    <td data-label="Học phí"><b>{money(sum.tuition)}</b></td>
                    <td data-label="Phát sinh"><b>{money(sum.adjustments)}</b></td>
                    <td data-label="Học liệu"><b>{money(sum.materials)}</b></td>
                    <td data-label="Khấu trừ"><b>{sum.credits ? `−${money(sum.credits)}` : "0đ"}</b></td>
                    <td data-label="Phải thu"><b>{money(sum.charges)}</b></td>
                    <td data-label="Đã thu"><b>{money(sum.collected)}</b></td>
                    <td data-label="Chưa thu"><b>{money(sum.outstanding)}</b></td>
                    <td data-label="Đã nộp">{rate}%</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className={s.muted}>
              Tháng đã nộp lấy đúng số tiền trên hóa đơn đã lưu; tháng chưa nộp tính theo danh sách lớp hiện tại. Tháng sau tháng hiện tại là số dự kiến.
              “Chưa theo dõi”: tháng chưa ai được bấm “Đã nộp”, nên tiền chưa thu của tháng đó không tính và không chuyển thành nợ cũ.
            </p>
          </>
        )}
    </div>
  );
}

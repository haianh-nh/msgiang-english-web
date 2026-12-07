"use client";

import { Fragment, useEffect, useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { Dialog } from "@/components/ui/Dialog";
import { apiGet, swrFetcher } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { useAction } from "@/lib/client/use-action";
import type { PayLine } from "@/lib/payroll/compute";
import { blockers, dm, hours, ITEM_LABEL, lessonPay, monthText, roleText, STATUS_TEXT, vnd, type PayrollRow } from "./derive";
import { draftFromProfile, emptyPay, PayFields, payProblem, savePay, type PayDraft } from "./PayFields";
import { PayrollActions, ReimbursementPanel } from "./PayrollExtras";
import s from "./payroll.module.css";

type MonthData = { month: string; rows: PayrollRow[]; noCard?: { userId: string; name: string }[]; pendingReimbursements?: number };

export function PayrollPage({ initialMonth }: { initialMonth: string }) {
  const { user } = useSession();
  const admin = !!user?.roles?.includes("admin");
  const [month, setMonth] = useState(initialMonth);
  const [flash, setFlash] = useState("");
  const q = useSWR<MonthData>(`/api/payroll?month=${month}`, swrFetcher as any);
  const rows = q.data?.rows || [];
  const done = (m: string) => { setFlash(m); q.mutate(); };

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>{admin ? "Lương nhân viên" : "Lương của tôi"}</h1>
          <p className={s.sub}>Tháng {monthText(month)} · tính từ lịch dạy, điểm danh và dạy thay</p>
        </div>
        <label className={s.month}>
          Tháng
          <input type="month" min="2026-11" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        </label>
      </header>
      {flash && <p className={s.flash} role="status">{flash}</p>}

      <ReimbursementPanel admin={admin} month={month} onChanged={done} />

      {q.error ? <ErrorState message={(q.error as Error).message} onRetry={() => q.mutate()} />
        : !q.data ? <Skeleton lines={4} />
        : admin ? <AdminTable rows={rows} noCard={q.data.noCard || []} month={month} onDone={done} />
        : rows.length ? <MyPay row={rows[0]} month={month} />
        : <EmptyState text="Chưa có thông tin lương của bạn. Hãy báo Admin." />}
    </div>
  );
}

function AdminTable({ rows, noCard, month, onDone }: { rows: PayrollRow[]; noCard: { userId: string; name: string }[]; month: string; onDone: (m: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<PayrollRow | null>(null);
  const total = rows.reduce((n, r) => n + r.line.total, 0);
  const paid = rows.filter((r) => r.status === "paid").length;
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
            <tr><th>Nhân viên</th><th className={s.num}>Giờ dạy</th><th className={s.num}>Lương cứng</th><th className={s.num} title="Tiền theo giờ dạy, dạy thay, dạy thêm; số âm là bị trừ">Tiền giờ</th><th className={s.num}>Phạt</th><th className={s.num}>Hoàn tiền</th><th className={s.num}>Điều chỉnh</th><th className={s.num}>Tổng</th><th>Trạng thái</th><th /></tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const l = r.line;
              const warn = blockers(l);
              return (
                <Fragment key={r.teacherId}>
                  <tr data-open={open === r.teacherId || undefined}>
                    <td>
                      <button type="button" className="linkish" onClick={() => setOpen(open === r.teacherId ? null : r.teacherId)} aria-expanded={open === r.teacherId} style={{ all: "unset", cursor: "pointer", fontWeight: 800 }}>
                        {open === r.teacherId ? "▾" : "▸"} {r.name}
                      </button>
                      {l.rate && <small>{l.payType === "fixed" ? "Lương cứng" : "Theo giờ"} · {vnd(l.rate.hourlyRate)}/giờ</small>}
                    </td>
                    <td className={s.num}>{hours(l.hours)}</td>
                    <td className={s.num}>{l.base ? vnd(l.base) : "—"}</td>
                    <td className={s.num}>{l.missingRate ? "—" : vnd(lessonPay(l))}</td>
                    <td className={`${s.num} ${l.penalties ? s.neg : ""}`}>{l.penalties ? vnd(-l.penalties) : "—"}</td>
                    <td className={s.num}>{l.reimbursements ? vnd(l.reimbursements) : "—"}</td>
                    <td className={s.num}>{l.adjustments ? vnd(l.adjustments) : "—"}</td>
                    <td className={s.num}><b>{l.missingRate ? "—" : vnd(l.total)}</b></td>
                    <td>
                      <span className={s.badge} data-tone={r.status}>{STATUS_TEXT[r.status]}</span>
                      {r.status === "open" && warn.map((w) => <span key={w} className={s.badge} data-tone="warn" style={{ marginLeft: 4 }}>{w}</span>)}
                    </td>
                    <td>
                      <div className={s.actions}>
                        <Button size="sm" variant="ghost" type="button" onClick={() => setEditing(r)}>Sửa lương</Button>
                        <PayrollActions row={r} month={month} onDone={onDone} />
                      </div>
                    </td>
                  </tr>
                  {open === r.teacherId && (
                    <tr><td colSpan={10}><Detail line={l} /></td></tr>
                  )}
                </Fragment>
              );
            })}
            {noCard.map((u) => (
              <tr key={u.userId}>
                <td><b>{u.name}</b><small>Chưa có hồ sơ lương</small></td>
                <td colSpan={7} className={s.sub}>Nhập mức lương để bắt đầu tính lương cho người này.</td>
                <td><span className={s.badge} data-tone="warn">Chưa có mức lương</span></td>
                <td><Button size="sm" variant="ghost" type="button" onClick={() => setEditing({ teacherId: "", userId: u.userId, name: u.name } as any)}>Nhập lương</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <EditPayDialog row={editing} onClose={() => setEditing(null)} onSaved={() => { const n = editing.name; setEditing(null); onDone(`Đã lưu lương của ${n}.`); }} />}
    </>
  );
}

function Detail({ line }: { line: PayLine }) {
  const items = line.items.filter((i) => i.amount !== 0 || i.type === "teach");
  return (
    <div className={s.detail}>
      {line.unattended.length > 0 && (
        <p className={s.notice}>Còn {line.unattended.length} buổi chưa điểm danh: {line.unattended.slice(0, 8).map((k) => { const [, d, , t] = k.split("|"); const cls = line.items.find((i) => i.key === k)?.className; return `${cls ? cls + " " : ""}${dm(d)} ${t}`; }).join(", ")}{line.unattended.length > 8 ? "…" : ""}. Vào Lịch dạy để điểm danh bù, hoặc cho nghỉ nếu buổi đó không học, rồi mới chốt được.</p>
      )}
      {items.length ? (
        <table className={s.items} aria-label="Chi tiết buổi dạy">
          <tbody>
            {items.map((i, n) => (
              <tr key={i.key + i.type + n}>
                <td>{dm(i.date)} {i.start}–{i.end}</td><td>{i.className}</td><td>{roleText(i.role)}</td><td>{ITEM_LABEL[i.type]}</td>
                <td className={s.num}>{i.hours ? hours(i.hours) : ""}</td>
                <td className={`${s.num} ${i.amount < 0 ? s.neg : ""}`}>{i.amount ? vnd(i.amount) : line.missingRate ? "—" : line.payType === "fixed" ? "trong lương cứng" : vnd(0)}</td>
              </tr>
            ))}
            {line.reimbursementItems.map((r) => <tr key={r.id}><td colSpan={4}>Hoàn tiền: {r.purpose}</td><td /><td className={`${s.num} ${s.pos}`}>{vnd(r.amount)}</td></tr>)}
            {line.adjustmentItems.map((a) => <tr key={a.id}><td colSpan={4}>Điều chỉnh: {a.note}</td><td /><td className={`${s.num} ${a.amount < 0 ? s.neg : s.pos}`}>{vnd(a.amount)}</td></tr>)}
          </tbody>
        </table>
      ) : <p className={s.sub}>Chưa có buổi dạy nào trong tháng.</p>}
    </div>
  );
}

function MyPay({ row, month }: { row: PayrollRow; month: string }) {
  const l = row.line;
  return (
    <section className={s.card} aria-label="Lương tháng">
      <div className={s.totals}>
        <div className={s.stat}><b>{vnd(l.total)}</b><span>Tổng lương T{monthText(month)}</span></div>
        <div className={s.stat}><b>{hours(l.hours)}</b><span>Giờ dạy</span></div>
        {l.base > 0 && <div className={s.stat}><b>{vnd(l.base)}</b><span>Lương cứng</span></div>}
        {l.penalties > 0 && <div className={s.stat}><b className={s.neg}>{vnd(-l.penalties)}</b><span>Phạt điểm danh muộn</span></div>}
        <div className={s.stat}><b>{STATUS_TEXT[row.status]}</b><span>{row.paidAt ? `Chuyển ngày ${dm(row.paidAt.slice(0, 10))}` : "Trạng thái"}</span></div>
      </div>
      {l.missingRate && <p className={s.notice}>Admin chưa nhập mức lương của bạn.</p>}
      <Detail line={l} />
    </section>
  );
}

function EditPayDialog({ row, onClose, onSaved }: { row: PayrollRow; onClose: () => void; onSaved: () => void }) {
  const act = useAction();
  const [pay, setPay] = useState<PayDraft | null>(row.teacherId ? null : emptyPay());
  useEffect(() => {
    if (!row.teacherId) return;
    apiGet(`/api/payroll/profile?teacherId=${encodeURIComponent(row.teacherId)}`).then((p) => setPay(draftFromProfile(p))).catch(() => setPay(emptyPay()));
  }, [row.teacherId]);
  const save = () => act.run(async () => {
    const problem = pay ? payProblem(pay) : "";
    if (problem) throw new Error(problem);
    await savePay({ teacherId: row.teacherId || null, userId: (row as any).userId }, pay!);
    onSaved();
  }, "Không lưu được thông tin lương.");
  return (
    <Dialog title={`Lương & ngân hàng · ${row.name}`} onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button><Button type="button" onClick={save} disabled={act.busy || !pay}>{act.busy ? "Đang lưu…" : "Lưu"}</Button></>}>
      {pay ? <PayFields value={pay} onChange={setPay} /> : <Skeleton lines={3} />}
    </Dialog>
  );
}

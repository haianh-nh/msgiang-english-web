"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { apiPost, ApiError, swrFetcher } from "@/lib/client/api";
import { arrearsText, billingRows, filterRows, groupByClass, money, monthLabel, totals, type BillingRow, type StatusFilter, type TuitionState } from "./derive";
import { AdjustmentDialog, BulkPaidDialog, BulkSentDialog, MaterialDialog, MessageDialog, PayDialog } from "./TuitionDialogs";
import s from "./tuition.module.css";

type Open =
  | { kind: "message" | "material" | "adjustment" | "pay"; row: BillingRow }
  | { kind: "bulk"; rows: BillingRow[]; label: string }
  | { kind: "bulkPaid"; rows: BillingRow[]; mode: "paid" | "unpaid" }
  | null;

const addMonth = (m: string, n: number) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export function TuitionPage({ today, initialMonth }: { today: string; initialMonth?: string }) {
  const [month, setMonth] = useState(initialMonth && /^\d{4}-\d{2}$/.test(initialMonth) ? initialMonth : today.slice(0, 7));
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<Open>(null);
  const [flash, setFlash] = useState("");
  const [confirmUnpaid, setConfirmUnpaid] = useState("");
  const [busyRow, setBusyRow] = useState("");
  const [rowError, setRowError] = useState("");

  const stateQ = useSWR<TuitionState>(`/api/tuition/state?month=${month}`, swrFetcher as any, { keepPreviousData: true });
  const classesQ = useSWR<{ classes: any[] }>("/api/classes", swrFetcher as any);
  const all = billingRows(stateQ.data && stateQ.data.monthKey === month ? stateQ.data : undefined, classesQ.data?.classes || []);
  const rows = filterRows(all, q, status);
  const groups = groupByClass(rows);
  const t = totals(rows);
  const unsent = rows.filter((r) => !r.sent && r.currentAmount > 0);
  // "Đã nộp tất cả" turns into "Hủy nộp tất cả" once everyone with tuition this month has paid.
  const payable = rows.filter((r) => r.currentAmount > 0 || r.paid);
  const unpaidRows = payable.filter((r) => !r.paid);
  const allPaid = payable.length > 0 && unpaidRows.length === 0;
  const ready = !!stateQ.data && !!classesQ.data && stateQ.data.monthKey === month;

  const changed = (m: string) => { setOpen(null); setFlash(m); stateQ.mutate(); };

  async function setPaid(r: BillingRow, paid: boolean) {
    if (!paid && confirmUnpaid !== r.studentId) return setConfirmUnpaid(r.studentId);
    // With old debt, ask whether the debt was paid too (the row total is this month only).
    if (paid && r.previousDebt > 0) return setOpen({ kind: "pay", row: r });
    if (busyRow) return;
    setBusyRow(r.studentId);
    setRowError("");
    try {
      await apiPost("/api/tuition/status", { studentId: r.studentId, monthKey: month, action: paid ? "paid" : "unpaid" });
      setConfirmUnpaid("");
      setFlash(paid
        ? `${r.studentName}: đã nộp học phí ${monthLabel(month).toLowerCase()}.`
        : `${r.studentName}: đã bỏ trạng thái đã nộp ${monthLabel(month).toLowerCase()}.`);
      await stateQ.mutate();
    } catch (e) {
      setRowError(e instanceof ApiError ? e.message : "Không cập nhật được học phí.");
    } finally {
      setBusyRow("");
    }
  }

  const toggle = (id: string) => setClosed((c) => { const n = new Set(c); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Học phí</h1>
          <p className={s.sub}>Thu trước theo tháng. Khoản phát sinh của học sinh mới được gộp vào hóa đơn tháng sau.</p>
        </div>
        <div className={s.monthNav}>
          <Link href="/hoc-phi/nam" className={s.yearLink}>Tổng theo năm</Link>
          <Button variant="ghost" size="sm" type="button" onClick={() => setMonth(addMonth(month, -1))} aria-label="Tháng trước">‹</Button>
          <label className={s.monthPick}>
            <span className="sr-only">Tháng</span>
            <input type="month" aria-label="Tháng" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </label>
          <Button variant="ghost" size="sm" type="button" onClick={() => setMonth(addMonth(month, 1))} aria-label="Tháng sau">›</Button>
        </div>
      </header>

      {flash && <p className={s.flash} role="status">{flash}</p>}
      {rowError && <p className={s.error} role="alert">{rowError}</p>}

      {stateQ.error || classesQ.error ? (
        <ErrorState message={"Không tải được học phí: " + ((stateQ.error || classesQ.error) as Error).message} onRetry={() => { stateQ.mutate(); classesQ.mutate(); }} />
      ) : !ready ? (
        <Skeleton lines={8} />
      ) : (
        <>
          <div className={s.stats}>
            <div className={s.stat}><span>Học phí {monthLabel(month).toLowerCase()}</span><strong>{money(t.total)}</strong><small>{rows.length} học sinh · phát sinh +{money(t.adjustment)} · khấu trừ −{money(t.credit)}</small></div>
            <div className={s.stat} data-tone="green"><span>Đã nộp</span><strong>{money(t.paidTotal)}</strong><small>{t.paidCount}/{rows.length} học sinh</small></div>
            <div className={s.stat} data-tone="red"><span>Còn phải thu tháng này</span><strong>{money(t.total - t.paidTotal)}</strong><small>chưa gồm nợ cũ</small></div>
            <div className={s.stat} data-tone="amber"><span>Nợ cũ</span><strong>{money(t.debt)}</strong><small>{rows.filter((r) => r.previousDebt > 0).length} học sinh còn nợ các tháng trước</small></div>
          </div>

          <div className={s.toolbar}>
            <input className={s.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm học sinh, lớp, số điện thoại…" aria-label="Tìm học sinh" />
            <select aria-label="Trạng thái" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
              <option value="all">Tất cả</option>
              <option value="unpaid">Chưa đóng</option>
              <option value="paid">Đã đóng</option>
              <option value="unsent">Chưa gửi</option>
            </select>
            <span className={s.muted}>Hiển thị {rows.length}/{all.length}</span>
            <span className={s.spacer} />
            <Button variant="ghost" size="sm" type="button" onClick={() => setClosed(new Set())}>Mở tất cả</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => setClosed(new Set(groups.map((g) => g.classId)))}>Thu gọn tất cả</Button>
            {allPaid ? (
              <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "bulkPaid", rows: payable.filter((r) => r.paid), mode: "unpaid" })}>
                Hủy nộp tất cả
              </Button>
            ) : (
              <Button variant="ghost" size="sm" type="button" disabled={!unpaidRows.length} onClick={() => setOpen({ kind: "bulkPaid", rows: unpaidRows, mode: "paid" })}>
                Đã nộp tất cả ({unpaidRows.length})
              </Button>
            )}
            <Button size="sm" type="button" disabled={!unsent.length} onClick={() => setOpen({ kind: "bulk", rows: unsent, label: "Danh sách đang lọc" })}>
              Đánh dấu đã gửi ({unsent.length})
            </Button>
          </div>

          {groups.length === 0 ? <EmptyState text="Không có học sinh phù hợp bộ lọc." /> : groups.map((g) => {
            const isClosed = closed.has(g.classId);
            const groupUnsent = g.items.filter((r) => !r.sent && r.currentAmount > 0);
            return (
              <section key={g.classId} className={s.group} aria-label={g.className}>
                <div className={s.groupHead}>
                  <button type="button" className={s.groupToggle} aria-expanded={!isClosed} onClick={() => toggle(g.classId)}>
                    <span>{isClosed ? "▸" : "▾"} {g.className}</span>
                    <small>{g.items.length} học sinh · {money(g.total)}{g.debt ? ` · nợ cũ ${money(g.debt)}` : ""} · đã đóng {g.paid}/{g.items.length} · đã gửi {g.sent}/{g.items.length}</small>
                  </button>
                  {groupUnsent.length > 0 && (
                    <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "bulk", rows: groupUnsent, label: `Lớp ${g.className}` })}>Gửi lớp này</Button>
                  )}
                </div>
                {!isClosed && (
                  <table className={s.table}>
                    <thead>
                      <tr>
                        <th>Học sinh</th><th>Buổi</th><th>Học phí</th><th>Phát sinh</th><th>Học liệu</th><th>Nợ cũ</th><th>Khấu trừ</th><th>Tổng</th><th>Trạng thái</th><th><span className="sr-only">Thao tác</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.items.map((r) => (
                        <tr key={r.studentId} aria-label={r.studentName}>
                          <td data-label="Học sinh"><b>{r.studentName}</b>{r.contact && <small>{r.contact}</small>}</td>
                          <td data-label="Buổi">{r.plannedSessions}</td>
                          <td data-label="Học phí">{money(r.tuitionAmount)}</td>
                          <td data-label="Phát sinh">
                            {r.adjustmentAmount ? <button type="button" className={s.linkCell} onClick={() => setOpen({ kind: "adjustment", row: r })}>{money(r.adjustmentAmount)}</button> : "0đ"}
                          </td>
                          <td data-label="Học liệu">
                            <button type="button" className={s.linkCell} onClick={() => setOpen({ kind: "material", row: r })}>{money(r.materialFee)}</button>
                            {r.materialNote && <small>{r.materialNote}</small>}
                          </td>
                          <td data-label="Nợ cũ">{r.previousDebt ? <><b className={s.debt}>{money(r.previousDebt)}</b><small>{arrearsText(r)}</small></> : "0đ"}</td>
                          <td data-label="Khấu trừ">{r.creditAmount ? `−${money(r.creditAmount)}` : "0đ"}</td>
                          <td data-label="Tổng"><b>{money(r.currentAmount)}</b></td>
                          <td data-label="Trạng thái">
                            {r.billingEligible === false && !r.currentAmount && !r.previousDebt
                              ? <span className={s.tag} data-tone="muted">Từ {monthLabel(r.regularStartMonth || "")}</span>
                              : <>
                                  <span className={s.tag} data-tone={r.paid ? "green" : "red"}>{r.paid ? "Đã đóng" : "Chưa đóng"}</span>
                                  {r.sent && <span className={s.tag} data-tone="blue">Đã gửi</span>}
                                </>}
                          </td>
                          <td className={s.actions}>
                            <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "message", row: r })}>Tin nhắn</Button>
                            {r.paid ? (
                              <Button variant="ghost" size="sm" type="button" disabled={busyRow === r.studentId} onClick={() => setPaid(r, false)}>
                                {confirmUnpaid === r.studentId ? "Xác nhận bỏ nộp" : "Bỏ nộp"}
                              </Button>
                            ) : r.amount > 0 ? (
                              <Button size="sm" type="button" disabled={busyRow === r.studentId} onClick={() => setPaid(r, true)}>
                                {busyRow === r.studentId ? "Đang lưu…" : "Đã nộp"}
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </section>
            );
          })}
        </>
      )}

      {open?.kind === "message" && <MessageDialog row={open.row} monthKey={month} onClose={() => setOpen(null)} onChanged={changed} onPay={() => (open.row.previousDebt > 0 ? setOpen({ kind: "pay", row: open.row }) : (setOpen(null), setPaid(open.row, true)))} />}
      {open?.kind === "pay" && <PayDialog row={open.row} monthKey={month} onClose={() => setOpen(null)} onChanged={changed} />}
      {open?.kind === "material" && <MaterialDialog row={open.row} monthKey={month} onClose={() => setOpen(null)} onChanged={changed} />}
      {open?.kind === "adjustment" && <AdjustmentDialog row={open.row} monthKey={month} onClose={() => setOpen(null)} onChanged={changed} />}
      {open?.kind === "bulkPaid" && <BulkPaidDialog rows={open.rows} monthKey={month} mode={open.mode} onClose={() => setOpen(null)} onChanged={changed} />}
      {open?.kind === "bulk" && <BulkSentDialog rows={open.rows} monthKey={month} label={open.label} onClose={() => setOpen(null)} onChanged={changed} />}
    </div>
  );
}

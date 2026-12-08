"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui";
import { ImageDrop } from "@/components/ui/ImageDrop";
import { Dialog, Field, dangerClass, formGridClass, noticeClass } from "@/components/ui/Dialog";
import { apiDelete, apiPatch, apiPost, swrFetcher } from "@/lib/client/api";
import { useAction } from "@/lib/client/use-action";
import { dm, hours, ITEM_LABEL, ratesText, monthText, payslipLines, payslipText, roleText, STATUS_TEXT, transferNote, vnd, type PayrollRow } from "./derive";
import s from "./payroll.module.css";

export type Reimbursement = {
  id: string; teacherId: string; name: string; amount: number; purpose: string; purchaseDate: string;
  status: "pending" | "approved" | "rejected"; rejectReason: string; payrollMonth: string; receiptUrl: string; createdAt: string;
  /** Payroll month it belongs to (pending: where approval would put it). */
  month?: string;
  /** Approved into a closed month: can no longer be deleted. */
  locked?: boolean;
};
const STATUS: Record<Reimbursement["status"], string> = { pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" };

/** Ứng tiền mua đồ (staff side): submit and follow their own requests. Admin uses ReimbursementsButton. */
export function ReimbursementPanel({ month, onChanged }: { admin?: boolean; month?: string; onChanged: (m: string) => void }) {
  const q = useSWR<{ items: Reimbursement[] }>(month ? `/api/reimbursements?month=${month}` : "/api/reimbursements", swrFetcher as any);
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<Reimbursement | null>(null);
  const act = useAction();
  const items = q.data?.items || [];
  const changed = (m: string) => { q.mutate(); onChanged(m); };

  const [removing, setRemoving] = useState<Reimbursement | null>(null);

  return (
    <section className={s.card} aria-label="Ứng tiền mua đồ">
      <div>
        <h2>Ứng tiền mua đồ</h2>
        {month && <p className={s.sub}>Các khoản tính vào lương tháng {monthText(month)}</p>}
      </div>
      {act.error && <p className={s.notice} role="alert">{act.error}</p>}
      {items.length ? (
        <ul className={s.reqs}>
          {items.map((r) => (
            <RequestItem key={r.id} r={r} onView={() => setViewing(r)}>
              {!r.locked && <Button size="sm" variant="ghost" type="button" onClick={() => setRemoving(r)} aria-label={`Xóa yêu cầu ${r.purpose}`}>Xóa</Button>}
            </RequestItem>
          ))}
        </ul>
      ) : <p className={s.empty}>{month ? `Tháng ${monthText(month)} không có khoản ứng tiền nào.` : ""} Tự bỏ tiền mua đồ cho trung tâm? Gửi số tiền, ảnh hóa đơn nếu có; Admin duyệt xong sẽ cộng vào lương.</p>}
      <Button block type="button" onClick={() => setAdding(true)}>+ Gửi yêu cầu ứng tiền</Button>
      {viewing && <ReceiptDialog item={viewing} onClose={() => setViewing(null)} />}
      {removing && <DeleteRequestDialog item={removing} onClose={() => setRemoving(null)} onDone={() => { setRemoving(null); changed("Đã xóa yêu cầu ứng tiền."); }} />}
      {adding && <SubmitDialog onClose={() => setAdding(false)} onDone={() => { setAdding(false); changed("Đã gửi yêu cầu ứng tiền. Admin sẽ duyệt."); }} />}
    </section>
  );
}

const TONE: Record<Reimbursement["status"], string> = { pending: "pending", approved: "paid", rejected: "warn" };

/** One ứng tiền request: receipt thumbnail, purpose, amount, status. */
function RequestItem({ r, admin, onView, children }: { r: Reimbursement; admin?: boolean; onView: () => void; children?: React.ReactNode }) {
  return (
    <li className={s.req}>
      <button type="button" className={s.thumb} onClick={onView} disabled={!r.receiptUrl} aria-label={`Xem hóa đơn ${r.purpose}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {r.receiptUrl ? <img src={r.receiptUrl} alt="" /> : <span aria-hidden>🧾</span>}
      </button>
      <div>
        {admin && <b>{r.name}</b>}
        <p>{r.purpose}</p>
        <small>
          {r.purchaseDate ? `Mua ngày ${dm(r.purchaseDate)}` : ""}
          {r.status === "approved" && r.payrollMonth ? `, vào lương tháng ${monthText(r.payrollMonth)}` : ""}
          {r.status === "pending" && r.month && !admin ? `, duyệt xong sẽ vào lương tháng ${monthText(r.month)}` : ""}
          {r.status === "rejected" && r.rejectReason ? `. Lý do từ chối: ${r.rejectReason}` : ""}
        </small>
      </div>
      <div className={s.reqSide}>
        <span className={s.reqAmt}>{vnd(r.amount)}</span>
        <span className={s.badge} data-tone={TONE[r.status]}>{STATUS[r.status]}</span>
        {children && <div className={s.actions}>{children}</div>}
      </div>
    </li>
  );
}

const TABS: Reimbursement["status"][] = ["pending", "approved", "rejected"];

/** Admin: "Yêu cầu ứng tiền" with a red count of requests waiting; opens the list to approve or reject. */
export function ReimbursementsButton({ month, onChanged }: { month?: string; onChanged: (m: string) => void }) {
  const count = useSWR<{ pending: number }>("/api/reimbursements?view=count", swrFetcher as any, { refreshInterval: 60_000 });
  const [open, setOpen] = useState(false);
  const n = count.data?.pending || 0;
  return (
    <>
      <span className={s.reqBtn}>
        <Button size="sm" type="button" onClick={() => setOpen(true)} aria-label={`Yêu cầu ứng tiền${n ? `, ${n} chờ duyệt` : ""}`}>Yêu cầu ứng tiền</Button>
        {n > 0 && <span className={s.count} aria-hidden>{n > 99 ? "99+" : n}</span>}
      </span>
      {open && <ReimbursementsDialog month={month} onClose={() => setOpen(false)} onChanged={(m) => { count.mutate(); onChanged(m); }} />}
    </>
  );
}

function ReimbursementsDialog({ month, onClose, onChanged }: { month?: string; onClose: () => void; onChanged: (m: string) => void }) {
  const q = useSWR<{ items: Reimbursement[] }>(`/api/reimbursements?status=all${month ? `&month=${month}` : ""}`, swrFetcher as any);
  const [tab, setTab] = useState<Reimbursement["status"]>("pending");
  const [viewing, setViewing] = useState<Reimbursement | null>(null);
  const [rejecting, setRejecting] = useState<Reimbursement | null>(null);
  const act = useAction();
  const all = q.data?.items || [];
  const items = all.filter((r) => r.status === tab);
  const changed = (m: string) => { q.mutate(); onChanged(m); };
  const approve = (r: Reimbursement) => act.run(async () => {
    const res = await apiPatch<{ payrollMonth: string }>(`/api/reimbursements/${r.id}`, { action: "approve" });
    changed(`Đã duyệt ${vnd(r.amount)} cho ${r.name}, cộng vào lương tháng ${monthText(res.payrollMonth)}.`);
  }, "Không duyệt được.");
  return (
    <>
      <Dialog title="Yêu cầu ứng tiền mua đồ" subtitle={month ? `Chờ duyệt: tất cả. Đã duyệt và từ chối: của tháng ${monthText(month)}.` : "Khoản được duyệt cộng vào kỳ lương gần nhất chưa chốt"} size="lg" onClose={onClose} busy={act.busy} error={act.error}
        footer={<Button variant="ghost" type="button" onClick={onClose}>Đóng</Button>}>
        <div className={s.tabs} role="group" aria-label="Lọc theo trạng thái">
          {TABS.map((t) => (
            <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {STATUS[t]} ({all.filter((r) => r.status === t).length})
            </button>
          ))}
        </div>
        {!q.data ? <p className={s.empty}>Đang tải…</p> : !items.length ? <p className={s.empty}>{tab === "pending" ? "Không có yêu cầu nào đang chờ duyệt." : "Chưa có yêu cầu nào."}</p> : (
          <ul className={s.reqs}>
            {items.map((r) => (
              <RequestItem key={r.id} r={r} admin onView={() => setViewing(r)}>
                {r.status === "pending" && <>
                  <Button size="sm" variant="ghost" type="button" onClick={() => setRejecting(r)} disabled={act.busy}>Từ chối</Button>
                  <Button size="sm" type="button" onClick={() => approve(r)} disabled={act.busy}>Duyệt</Button>
                </>}
              </RequestItem>
            ))}
          </ul>
        )}
      </Dialog>
      {viewing && <ReceiptDialog item={viewing} onClose={() => setViewing(null)} />}
      {rejecting && <RejectDialog item={rejecting} onClose={() => setRejecting(null)} onDone={(m) => { setRejecting(null); changed(m); }} />}
    </>
  );
}

function SubmitDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  const [v, setV] = useState({ amount: "", purpose: "", date: today });
  const [file, setFile] = useState<File | null>(null);
  const submit = () => act.run(async () => {
    if (!Number(v.amount)) throw new Error("Nhập số tiền.");
    if (!v.purpose.trim()) throw new Error("Nhập mục đích mua.");
    let receiptPath = "";
    if (file) {
      const ext = (file.name.split(".").pop() || "").toLowerCase();
      const up = await apiPost<{ path: string; uploadUrl: string }>("/api/reimbursements/upload-url", { ext, size: file.size });
      const res = await fetch(up.uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type || "image/jpeg" } });
      if (!res.ok) throw new Error("Không tải được ảnh hóa đơn lên.");
      receiptPath = up.path;
    }
    await apiPost("/api/reimbursements", { amount: Number(v.amount), purpose: v.purpose.trim(), purchaseDate: v.date, receiptPath });
    onDone();
  }, "Không gửi được yêu cầu.");
  return (
    <Dialog title="Yêu cầu ứng tiền mua đồ" size="sm" onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button><Button type="button" onClick={submit} disabled={act.busy}>{act.busy ? "Đang gửi…" : "Gửi yêu cầu"}</Button></>}>
      <div className={formGridClass}>
        <Field label="Số tiền (đ)"><input inputMode="numeric" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Ngày mua"><input type="date" value={v.date} max={today} onChange={(e) => setV({ ...v, date: e.target.value })} /></Field>
        <Field label="Mục đích" full><input value={v.purpose} maxLength={500} placeholder="Mua giấy in, bút lông cho lớp G3.1" onChange={(e) => setV({ ...v, purpose: e.target.value })} /></Field>
      </div>
      <p className={s.fieldLabel}>Ảnh hóa đơn <small>(không bắt buộc)</small></p>
      <ImageDrop label="Ảnh hóa đơn" file={file} onChange={setFile} />
      {v.amount && <p className={noticeClass}>{vnd(Number(v.amount))} sẽ được cộng vào kỳ lương gần nhất chưa chốt sau khi Admin duyệt.</p>}
    </Dialog>
  );
}

function DeleteRequestDialog({ item, onClose, onDone }: { item: Reimbursement; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const go = () => act.run(async () => { await apiDelete(`/api/reimbursements/${item.id}`); onDone(); }, "Không xóa được yêu cầu.");
  return (
    <Dialog title="Xóa yêu cầu ứng tiền?" size="sm" onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Không xóa</Button><Button className={dangerClass} type="button" onClick={go} disabled={act.busy}>{act.busy ? "Đang xóa…" : "Xóa yêu cầu"}</Button></>}>
      <p style={{ margin: 0 }}>Yêu cầu <b>{vnd(item.amount)}</b> cho “{item.purpose}” sẽ bị xóa hẳn{item.receiptUrl ? ", cả ảnh hóa đơn" : ""}. Không khôi phục được.</p>
      {item.status === "approved" && item.payrollMonth && <p className={noticeClass}>Khoản này đã được duyệt. Xóa đi thì lương tháng {monthText(item.payrollMonth)} sẽ bớt {vnd(item.amount)}.</p>}
    </Dialog>
  );
}

function RejectDialog({ item, onClose, onDone }: { item: Reimbursement; onClose: () => void; onDone: (m: string) => void }) {
  const act = useAction();
  const [reason, setReason] = useState("");
  const go = () => act.run(async () => {
    if (!reason.trim()) throw new Error("Nhập lý do từ chối.");
    await apiPatch(`/api/reimbursements/${item.id}`, { action: "reject", reason: reason.trim() });
    onDone(`Đã từ chối khoản ${vnd(item.amount)} của ${item.name}.`);
  }, "Không từ chối được.");
  return (
    <Dialog title={`Từ chối ứng tiền · ${item.name}`} subtitle={`${vnd(item.amount)} · ${item.purpose}`} size="sm" onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button><Button type="button" onClick={go} disabled={act.busy}>Từ chối</Button></>}>
      <Field label="Lý do (nhân viên sẽ thấy)"><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
    </Dialog>
  );
}

function ReceiptDialog({ item, onClose }: { item: Reimbursement; onClose: () => void }) {
  return (
    <Dialog title={`Hóa đơn · ${item.name}`} subtitle={`${vnd(item.amount)} · ${item.purpose}`} onClose={onClose}
      footer={<Button type="button" onClick={onClose}>Đóng</Button>}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={s.receipt} src={item.receiptUrl} alt={`Hóa đơn ${item.purpose}`} />
    </Dialog>
  );
}

/** Why this month cannot be closed yet ("" when it can). */
export function closeBlocker(row: PayrollRow, month: string): string {
  const now = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
  if (month >= now) return "Tháng chưa kết thúc";
  if (row.line.missingRate) return "Chưa có mức lương";
  if (row.line.unattended.length) return `Còn ${row.line.unattended.length} buổi chưa điểm danh`;
  return "";
}

/** The payslip itself: summary lines, total, then every lesson. Used by Admin and by staff. */
const STEP_TEXT = ["Đang tính", "Đã chốt", "Đã chuyển"] as const;

/** Where this month's pay is: Đang tính → Đã chốt → Đã chuyển. */
export function PaySteps({ row }: { row: PayrollRow }) {
  const at = row.status === "paid" ? 2 : row.status === "closed" ? 1 : 0;
  const when = [null, row.closedAt, row.paidAt];
  return (
    <ol className={s.steps} aria-label="Trạng thái lương">
      {STEP_TEXT.map((t, i) => (
        <li key={t} data-done={i < at || (i === 2 && at === 2) || undefined} data-now={i === at && at < 2 || undefined} aria-current={i === at ? "step" : undefined}>
          {t}
          {when[i] && <small>ngày {dm(String(when[i]).slice(0, 10))}</small>}
          {i === 0 && at === 0 && <small>Cập nhật theo điểm danh</small>}
        </li>
      ))}
    </ol>
  );
}

/** The payslip itself: summary lines with leaders, the total, then every lesson. Admin and staff see the same slip. */
export function Payslip({ row, month }: { row: PayrollRow; month: string }) {
  const l = row.line;
  const lines = payslipLines(l);
  const items = l.items.filter((i) => i.type !== "late");
  const lessons = new Set(items.map((i) => i.key)).size;
  return (
    <article className={s.slip} aria-label={`Phiếu lương tháng ${monthText(month)} của ${row.name}`}>
      <header className={s.slipBand}>
        <b>Phiếu lương tháng {monthText(month)}</b>
        <span>Ms.Giang English</span>
      </header>
      <div className={s.slipWho}>
        <div>
          <h3>{row.name}</h3>
          <p>{ratesText(l)}</p>
        </div>
        <span className={s.badge} data-tone={row.status}>{STATUS_TEXT[row.status]}</span>
      </div>
      <div className={s.slipBody}>
        {l.unattended.length > 0 && (
          <p className={s.notice}>Còn {l.unattended.length} buổi chưa điểm danh: {l.unattended.slice(0, 8).map((k) => { const [, d, , t] = k.split("|"); const cls = l.items.find((i) => i.key === k)?.className; return `${cls ? cls + " " : ""}${dm(d || "")} ${t || ""}`.trim(); }).join(", ")}{l.unattended.length > 8 ? "…" : ""}. Điểm danh bù ở Lịch dạy, hoặc cho nghỉ nếu buổi đó không học.</p>
        )}
        <dl className={s.lines}>
          <div className={s.line}><dt>Tổng giờ dạy <small>{lessons} buổi</small></dt><dd>{hours(l.hours)}</dd></div>
          {lines.map((x) => (
            <div className={s.line} key={x.label}>
              <dt>{x.label}{x.detail && <small>{x.detail}</small>}</dt>
              {x.amount === null ? <dd className={s.inBase}>trong lương cứng</dd>
                : <dd className={x.amount < 0 ? s.neg : undefined}>{l.missingRate ? "—" : vnd(x.amount)}</dd>}
            </div>
          ))}
        </dl>
        <div className={s.total}><span>Tổng nhận</span><b>{l.missingRate ? "—" : vnd(l.total)}</b></div>
        {items.length > 0 && (
          <details className={s.lessons}>
            <summary>Xem từng buổi ({lessons} buổi)</summary>
            <table className={s.lessonTable}>
              <tbody>
                {items.map((i, n) => (
                  <tr key={i.key + i.type + n} data-miss={l.unattended.includes(i.key) || undefined}>
                    <td>{dm(i.date)}<br />{i.start}–{i.end}</td>
                    <td>{i.className}{i.cat && i.cat !== "main" && <> <span className={s.tag} data-t="kind">{i.cat === "one_on_one" ? "1-1" : "Học kèm"}</span></>}{l.unattended.includes(i.key) && <><br /><small className={s.neg}>chưa điểm danh</small></>}</td>
                    <td>{roleText(i.role)}</td>
                    <td><span className={s.tag} data-t={i.type}>{ITEM_LABEL[i.type]}</span></td>
                    <td className={s.num}>{i.hours ? hours(i.hours) : ""}</td>
                    <td className={`${s.num} ${i.amount < 0 ? s.neg : ""}`}>{i.amount ? vnd(i.amount) : l.missingRate ? "—" : l.payType === "fixed" ? "" : vnd(0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </div>
    </article>
  );
}

function printSlip(row: PayrollRow, month: string) {
  const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  const rows = payslipLines(row.line).map((x) => `<tr><td>${esc(x.label)}</td><td>${esc(x.detail)}</td><td style="text-align:right">${x.amount === null ? "trong lương cứng" : vnd(x.amount)}</td></tr>`).join("");
  const w = window.open("", "_blank", "width=720,height=900");
  if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Phiếu lương ${esc(row.name)} ${monthText(month)}</title><style>body{font:14px system-ui,sans-serif;margin:32px;color:#111}h1{font-size:20px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:16px}td{padding:8px 6px;border-bottom:1px solid #ddd}tfoot td{font-weight:800;font-size:16px;border-top:2px solid #111}</style></head><body><h1>Ms.Giang English · Phiếu lương tháng ${monthText(month)}</h1><div>Nhân viên: <b>${esc(row.name)}</b> · Tổng giờ dạy: ${hours(row.line.hours)}</div><table><tbody>${rows}</tbody><tfoot><tr><td colspan="2">TỔNG NHẬN</td><td style="text-align:right">${vnd(row.line.total)}</td></tr></tfoot></table></body></html>`);
  w.document.close(); w.focus(); w.print();
}

/** Admin: the payslip popup, with close / undo close / transfer. */
export function PayslipDialog({ row, month, onClose, onDone }: { row: PayrollRow; month: string; onClose: () => void; onDone: (m: string) => void }) {
  const act = useAction();
  const [adjusting, setAdjusting] = useState(false);
  const [transfer, setTransfer] = useState(false);
  const [copied, setCopied] = useState(false);
  const why = closeBlocker(row, month);
  const close = () => act.run(async () => {
    await apiPost("/api/payroll/close", { teacherId: row.teacherId, month });
    onDone(`Đã chốt lương tháng ${monthText(month)} của ${row.name}: ${vnd(row.line.total)}.`);
  }, "Không chốt được.");
  const reopen = () => act.run(async () => {
    await apiDelete("/api/payroll/close", { teacherId: row.teacherId, month });
    onDone(`Đã hủy chốt lương tháng ${monthText(month)} của ${row.name}.`);
  }, "Không hủy chốt được.");
  const copy = async () => { try { await navigator.clipboard.writeText(payslipText(row, month)); setCopied(true); } catch { setCopied(false); } };
  return (
    <>
      <Dialog title={`Lương của ${row.name}`} subtitle={row.paidAt ? `Đã chuyển ngày ${dm(row.paidAt.slice(0, 10))}` : row.closedAt ? `Đã chốt ngày ${dm(row.closedAt.slice(0, 10))}` : `Tháng ${monthText(month)}, chưa chốt`} size="lg" onClose={onClose} busy={act.busy} error={act.error}
        footer={<>
          {row.status === "open" && why && <span className={s.closeWhy}>{why}, chưa chốt được</span>}
          <Button variant="ghost" type="button" onClick={copy}>{copied ? "Đã chép phiếu" : "Chép phiếu lương"}</Button>
          <Button variant="ghost" type="button" onClick={() => printSlip(row, month)}>In / PDF</Button>
          {row.status === "open" && <Button variant="ghost" type="button" onClick={() => setAdjusting(true)} disabled={act.busy}>Điều chỉnh</Button>}
          {row.status === "open" && <Button type="button" onClick={close} disabled={act.busy || !!why} title={why ? `${why}, chưa chốt được` : undefined}>{act.busy ? "Đang chốt…" : "Chốt lương"}</Button>}
          {row.status === "closed" && <Button variant="ghost" type="button" onClick={reopen} disabled={act.busy}>Hủy chốt</Button>}
          {row.status === "closed" && <Button type="button" onClick={() => setTransfer(true)}>Chuyển tiền</Button>}
        </>}>
        <div className={s.slipStage}><Payslip row={row} month={month} /></div>
      </Dialog>
      {adjusting && <AdjustDialog row={row} month={month} onClose={() => setAdjusting(false)} onDone={(m) => { setAdjusting(false); onDone(m); }} />}
      {transfer && <TransferDialog row={row} month={month} onClose={() => setTransfer(false)} onDone={(m) => { setTransfer(false); onDone(m); }} />}
    </>
  );
}

function AdjustDialog({ row, month, onClose, onDone }: { row: PayrollRow; month: string; onClose: () => void; onDone: (m: string) => void }) {
  const act = useAction();
  const [v, setV] = useState({ sign: "+", amount: "", note: "" });
  const add = () => act.run(async () => {
    if (!Number(v.amount)) throw new Error("Nhập số tiền.");
    if (!v.note.trim()) throw new Error("Nhập ghi chú.");
    const amount = Number(v.amount) * (v.sign === "-" ? -1 : 1);
    await apiPost("/api/payroll/adjustments", { teacherId: row.teacherId, month, amount, note: v.note.trim() });
    onDone(`Đã ${amount > 0 ? "cộng" : "trừ"} ${vnd(Math.abs(amount))} vào lương ${row.name}.`);
  }, "Không lưu được điều chỉnh.");
  const remove = (id: string) => act.run(async () => {
    await apiDelete("/api/payroll/adjustments", { id });
    onDone("Đã xóa điều chỉnh.");
  }, "Không xóa được.");
  return (
    <Dialog title={`Điều chỉnh lương · ${row.name}`} subtitle={`Tháng ${monthText(month)}`} size="sm" onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Đóng</Button><Button type="button" onClick={add} disabled={act.busy}>Thêm</Button></>}>
      {row.line.adjustmentItems.length > 0 && (
        <table className={s.items}><tbody>
          {row.line.adjustmentItems.map((a) => (
            <tr key={a.id}><td>{a.note}</td><td className={s.num}>{vnd(a.amount)}</td><td><Button size="sm" variant="ghost" type="button" onClick={() => remove(a.id)}>Xóa</Button></td></tr>
          ))}
        </tbody></table>
      )}
      <div className={formGridClass}>
        <Field label="Loại">
          <select value={v.sign} onChange={(e) => setV({ ...v, sign: e.target.value })}><option value="+">Cộng (thưởng, phụ cấp)</option><option value="-">Trừ</option></select>
        </Field>
        <Field label="Số tiền (đ)"><input inputMode="numeric" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Ghi chú" full><input value={v.note} maxLength={300} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
      </div>
    </Dialog>
  );
}

function TransferDialog({ row, month, onClose, onDone }: { row: PayrollRow; month: string; onClose: () => void; onDone: (m: string) => void }) {
  const act = useAction();
  const q = useSWR<{ bank: { bankName: string; accountNumber: string; accountName: string } | null; qrUrl: string }>(`/api/payroll/profile?teacherId=${encodeURIComponent(row.teacherId)}`, swrFetcher as any);
  const [copied, setCopied] = useState("");
  const note = transferNote(month, row.name);
  const copy = async (label: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(label); } catch { setCopied(""); } };
  const paid = () => act.run(async () => {
    await apiPost("/api/payroll/paid", { teacherId: row.teacherId, month });
    onDone(`Đã ghi nhận chuyển ${vnd(row.line.total)} cho ${row.name}.`);
  }, "Không ghi nhận được.");
  const bank = q.data?.bank;
  const lines: [string, string][] = bank ? [["Ngân hàng", bank.bankName], ["Số tài khoản", bank.accountNumber], ["Chủ tài khoản", bank.accountName], ["Số tiền", String(row.line.total)], ["Nội dung", note]] : [];
  return (
    <Dialog title={`Chuyển lương cho ${row.name}`} subtitle={`Lương tháng ${monthText(month)}`} onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Đóng</Button><Button type="button" onClick={paid} disabled={act.busy || !bank}>{act.busy ? "Đang lưu…" : "Đã chuyển"}</Button></>}>
      {!q.data ? <p className={s.empty}>Đang tải tài khoản…</p> : !bank?.accountNumber ? (
        <p className={noticeClass}>Chưa có tài khoản ngân hàng của {row.name}. Nhập ở trang Nhân viên (Sửa → Lương &amp; ngân hàng).</p>
      ) : (
        <div className={s.transfer}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {q.data.qrUrl ? <img className={s.qr} src={q.data.qrUrl} alt={`Mã QR ngân hàng của ${row.name}`} /> : <div className={s.qrEmpty}>Chưa có ảnh QR. Chuyển theo số tài khoản bên cạnh.</div>}
          <div>
            <div className={s.payTo}><span className={s.sub}>Số tiền cần chuyển</span><span className={s.bigAmount}>{vnd(row.line.total)}</span></div>
            {lines.map(([label, value]) => (
              <div key={label} className={s.copyRow}>
                <span>{label}</span>
                <b>{label === "Số tiền" ? vnd(Number(value)) : value || "—"}</b>
                {value ? <Button size="sm" variant="ghost" type="button" onClick={() => copy(label, value)}>{copied === label ? "Đã chép" : "Chép"}</Button> : <span />}
              </div>
            ))}
          </div>
        </div>
      )}
      {bank?.accountNumber && <p className={s.sub}>Quét QR hoặc chép số tài khoản vào app ngân hàng, nhập đúng số tiền và nội dung. Chuyển xong bấm “Đã chuyển”.</p>}
    </Dialog>
  );
}

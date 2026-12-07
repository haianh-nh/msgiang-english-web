"use client";

import { useState } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui";
import { Dialog, Field, formGridClass, noticeClass } from "@/components/ui/Dialog";
import { apiDelete, apiPatch, apiPost, swrFetcher } from "@/lib/client/api";
import { useAction } from "@/lib/client/use-action";
import { dm, monthText, transferNote, vnd, type PayrollRow } from "./derive";
import s from "./payroll.module.css";

export type Reimbursement = {
  id: string; teacherId: string; name: string; amount: number; purpose: string; purchaseDate: string;
  status: "pending" | "approved" | "rejected"; rejectReason: string; payrollMonth: string; receiptUrl: string; createdAt: string;
};
const STATUS: Record<Reimbursement["status"], string> = { pending: "Chờ duyệt", approved: "Đã duyệt", rejected: "Từ chối" };

/** Hoàn tiền mua đồ: staff submit and follow theirs; Admin approves or rejects. */
export function ReimbursementPanel({ admin, onChanged }: { admin: boolean; month: string; onChanged: (m: string) => void }) {
  const q = useSWR<{ items: Reimbursement[] }>("/api/reimbursements", swrFetcher as any);
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<Reimbursement | null>(null);
  const [rejecting, setRejecting] = useState<Reimbursement | null>(null);
  const act = useAction();
  const items = q.data?.items || [];
  const changed = (m: string) => { q.mutate(); onChanged(m); };

  const approve = (r: Reimbursement) => act.run(async () => {
    const res = await apiPatch<{ payrollMonth: string }>(`/api/reimbursements/${r.id}`, { action: "approve" });
    changed(`Đã duyệt ${vnd(r.amount)} cho ${r.name}, cộng vào lương tháng ${monthText(res.payrollMonth)}.`);
  }, "Không duyệt được.");
  const withdraw = (r: Reimbursement) => act.run(async () => {
    await apiDelete(`/api/reimbursements/${r.id}`);
    changed("Đã rút yêu cầu hoàn tiền.");
  }, "Không rút được yêu cầu.");

  if (admin) {
    if (!items.length) return null;
    return (
      <section className={s.card} aria-label="Hoàn tiền chờ duyệt">
        <p className={s.notice}>{items.length} khoản hoàn tiền mua đồ chờ duyệt</p>
        {act.error && <p className={s.notice} role="alert">{act.error}</p>}
        <table className={s.items}>
          <tbody>
            {items.map((r) => (
              <tr key={r.id}>
                <td><b>{r.name}</b><br /><small>{r.purchaseDate ? `Mua ${dm(r.purchaseDate)}` : ""}</small></td>
                <td>{r.purpose}</td>
                <td className={s.num}><b>{vnd(r.amount)}</b></td>
                <td>
                  <div className={s.actions}>
                    {r.receiptUrl && <Button size="sm" variant="ghost" type="button" onClick={() => setViewing(r)}>Xem hóa đơn</Button>}
                    <Button size="sm" type="button" onClick={() => approve(r)} disabled={act.busy}>Duyệt</Button>
                    <Button size="sm" variant="ghost" type="button" onClick={() => setRejecting(r)} disabled={act.busy}>Từ chối</Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {viewing && <ReceiptDialog item={viewing} onClose={() => setViewing(null)} />}
        {rejecting && <RejectDialog item={rejecting} onClose={() => setRejecting(null)} onDone={(m) => { setRejecting(null); changed(m); }} />}
      </section>
    );
  }

  return (
    <section className={s.card} aria-label="Hoàn tiền mua đồ">
      <div className={s.head}>
        <h2>Hoàn tiền mua đồ</h2>
        <Button size="sm" type="button" onClick={() => setAdding(true)}>+ Gửi hoàn tiền</Button>
      </div>
      {act.error && <p className={s.notice} role="alert">{act.error}</p>}
      {items.length ? (
        <table className={s.items}>
          <tbody>
            {items.map((r) => (
              <tr key={r.id}>
                <td>{r.purchaseDate ? dm(r.purchaseDate) : ""}</td>
                <td>{r.purpose}{r.status === "rejected" && r.rejectReason ? <small> — {r.rejectReason}</small> : null}</td>
                <td className={s.num}>{vnd(r.amount)}</td>
                <td>
                  <span className={s.badge} data-tone={r.status === "approved" ? "paid" : r.status === "rejected" ? "warn" : undefined}>{STATUS[r.status]}</span>
                  {r.status === "approved" && r.payrollMonth && <small> vào lương T{monthText(r.payrollMonth)}</small>}
                </td>
                <td>{r.status === "pending" && <Button size="sm" variant="ghost" type="button" onClick={() => withdraw(r)} disabled={act.busy}>Rút</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <p className={s.sub}>Mua đồ cho trung tâm bằng tiền của bạn? Gửi kèm ảnh hóa đơn; Admin duyệt xong sẽ cộng vào lương.</p>}
      {adding && <SubmitDialog onClose={() => setAdding(false)} onDone={() => { setAdding(false); changed("Đã gửi yêu cầu hoàn tiền. Admin sẽ duyệt."); }} />}
    </section>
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
    if (!file) throw new Error("Chọn ảnh hóa đơn.");
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const up = await apiPost<{ path: string; uploadUrl: string }>("/api/reimbursements/upload-url", { ext, size: file.size });
    const res = await fetch(up.uploadUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type || "image/jpeg" } });
    if (!res.ok) throw new Error("Không tải được ảnh hóa đơn lên.");
    await apiPost("/api/reimbursements", { amount: Number(v.amount), purpose: v.purpose.trim(), purchaseDate: v.date, receiptPath: up.path });
    onDone();
  }, "Không gửi được yêu cầu.");
  return (
    <Dialog title="Gửi hoàn tiền mua đồ" size="sm" onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button><Button type="button" onClick={submit} disabled={act.busy}>{act.busy ? "Đang gửi…" : "Gửi"}</Button></>}>
      <div className={formGridClass}>
        <Field label="Số tiền (đ)"><input inputMode="numeric" value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Ngày mua"><input type="date" value={v.date} max={today} onChange={(e) => setV({ ...v, date: e.target.value })} /></Field>
        <Field label="Mục đích" full><input value={v.purpose} maxLength={500} placeholder="Mua giấy in, bút lông cho lớp G3.1" onChange={(e) => setV({ ...v, purpose: e.target.value })} /></Field>
        <Field label="Ảnh hóa đơn" full><input type="file" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} /></Field>
      </div>
      {v.amount && <p className={noticeClass}>{vnd(Number(v.amount))} sẽ được cộng vào kỳ lương gần nhất chưa chốt sau khi Admin duyệt.</p>}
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
    <Dialog title={`Từ chối hoàn tiền · ${item.name}`} subtitle={`${vnd(item.amount)} · ${item.purpose}`} size="sm" onClose={onClose} busy={act.busy} error={act.error}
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

/** Per-row Admin actions: adjust, close (or reopen), transfer and mark paid. */
export function PayrollActions({ row, month, onDone }: { row: PayrollRow; month: string; onDone: (m: string) => void }) {
  const act = useAction();
  const [adjusting, setAdjusting] = useState(false);
  const [transfer, setTransfer] = useState(false);
  const close = () => act.run(async () => {
    await apiPost("/api/payroll/close", { teacherId: row.teacherId, month });
    onDone(`Đã chốt lương tháng ${monthText(month)} của ${row.name}: ${vnd(row.line.total)}.`);
  }, "Không chốt được.");
  const reopen = () => act.run(async () => {
    await apiDelete("/api/payroll/close", { teacherId: row.teacherId, month });
    onDone(`Đã mở lại lương tháng ${monthText(month)} của ${row.name}.`);
  }, "Không mở lại được.");
  const now = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
  const why = month >= now ? "Tháng chưa kết thúc" : row.line.missingRate ? "Chưa có mức lương" : row.line.unattended.length ? "Còn buổi chưa điểm danh" : "";
  return (
    <>
      {row.status === "open" && <Button size="sm" variant="ghost" type="button" onClick={() => setAdjusting(true)}>Điều chỉnh</Button>}
      {row.status === "open" && <Button size="sm" type="button" onClick={close} disabled={act.busy || !!why} title={why ? `${why}, chưa chốt được` : `Chốt lương tháng ${monthText(month)}`}>Chốt</Button>}
      {row.status === "closed" && <Button size="sm" type="button" onClick={() => setTransfer(true)}>Chuyển tiền</Button>}
      {row.status === "closed" && <Button size="sm" variant="ghost" type="button" onClick={reopen} disabled={act.busy}>Mở lại</Button>}
      {row.status === "paid" && <small>Chuyển {row.paidAt ? dm(row.paidAt.slice(0, 10)) : ""}</small>}
      {act.error && <small className={s.neg} role="alert">{act.error}</small>}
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
    <Dialog title={`Chuyển lương · ${row.name}`} subtitle={`Tháng ${monthText(month)} · ${vnd(row.line.total)}`} size="sm" onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Đóng</Button><Button type="button" onClick={paid} disabled={act.busy || !bank}>{act.busy ? "Đang lưu…" : "Đã chuyển"}</Button></>}>
      {!q.data ? <p className={noticeClass}>Đang tải tài khoản…</p> : !bank?.accountNumber ? (
        <p className={noticeClass}>Chưa có tài khoản ngân hàng của {row.name}. Bấm Sửa lương để nhập.</p>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {q.data.qrUrl ? <img className={s.qr} src={q.data.qrUrl} alt={`QR ngân hàng của ${row.name}`} /> : <p className={noticeClass}>Chưa có ảnh QR, chuyển theo số tài khoản.</p>}
          {lines.map(([label, value]) => (
            <div key={label} className={s.copyRow}>
              <span>{label}</span>
              <b>{label === "Số tiền" ? vnd(Number(value)) : value || "—"}</b>
              {value && <Button size="sm" variant="ghost" type="button" onClick={() => copy(label, value)}>{copied === label ? "Đã chép" : "Chép"}</Button>}
            </div>
          ))}
          <p className={noticeClass}>Quét QR hoặc chép số tài khoản bằng app ngân hàng, nhập đúng số tiền và nội dung. Chuyển xong bấm “Đã chuyển”.</p>
        </>
      )}
    </Dialog>
  );
}

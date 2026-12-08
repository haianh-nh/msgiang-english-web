"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { Button } from "@/components/ui";
import { Dialog, Field, dangerClass, formGridClass, noticeClass } from "@/components/ui/Dialog";
import { apiPatch, apiPost, swrFetcher } from "@/lib/client/api";
import { copyImage } from "@/lib/client/copy-image";
import { drawTuitionQr } from "@/lib/client/qr-card";
import { transferNote, VN_BANKS, vietqrPayload } from "@/lib/vietqr";
import { useAction } from "@/lib/client/use-action";
import { adjustmentText, arrearsText, messageText, money, monthLabel, TOTAL_LABEL, type BillingRow, type PayeeAccount } from "./derive";
import s from "./tuition.module.css";

async function copy(text: string) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.left = "-9999px";
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
}

export function MessageDialog({ row, monthKey, onClose, onChanged, onPay }: { row: BillingRow; monthKey: string; onClose: () => void; onChanged: (m: string) => void; onPay: () => void }) {
  const settings = useSWR<{ settings: Record<string, any> }>("/api/settings", swrFetcher as any).data?.settings;
  const bin = String(settings?.tuition_bank_bin || "");
  const bank: (PayeeAccount & { bin: string }) | undefined = settings?.tuition_bank_account
    ? { bin, bankName: VN_BANKS.find((b) => b.bin === bin)?.name || "", account: String(settings.tuition_bank_account), holder: String(settings.tuition_bank_holder || "") }
    : undefined;
  const text = messageText(row, monthKey, bank);
  const qr = useTuitionQr(row, monthKey, bank, String(settings?.center_name || "Ms.Giang English"), !!settings);
  const [copied, setCopied] = useState(false);
  const act = useAction();
  const mark = (action: "sent", msg: string) =>
    act.run(() => apiPost("/api/tuition/status", { studentId: row.studentId, monthKey, action })).then((ok) => ok && onChanged(msg));
  return (
    <Dialog title="Học phí gửi phụ huynh" subtitle={`${row.studentName} · ${row.className} · ${monthLabel(monthKey)}`} onClose={onClose} busy={act.busy} error={act.error} size="lg"
      footer={<>
        {qr.canAddDebt && (
          <label className={`${s.checkLine} ${s.footCheck}`}>
            <input type="checkbox" checked={qr.withDebt} onChange={(e) => qr.setWithDebt(e.target.checked)} />
            <span>QR gồm cả công nợ cũ ({money(row.previousDebt)})</span>
          </label>
        )}
        {qr.state === "ok" && <>
          <Button type="button" variant="ghost" disabled={!qr.img} onClick={qr.copy}>Chép ảnh QR</Button>
          {qr.img ? <a className="btnLink" href={qr.img} download={qr.fileName}><Button type="button" variant="ghost">Tải ảnh QR</Button></a> : <Button type="button" variant="ghost" disabled>Tải ảnh QR</Button>}
        </>}
        <Button variant="ghost" type="button" onClick={async () => { try { await copy(text); setCopied(true); } catch { act.setError("Không copy được, hãy chọn chữ và copy thủ công."); } }}>
          {copied ? "Đã copy ✓" : "Copy nội dung"}
        </Button>
        {!row.sent && <Button variant="ghost" type="button" disabled={act.busy} onClick={() => mark("sent", `Đã đánh dấu đã gửi học phí cho ${row.studentName}.`)}>Đánh dấu đã gửi</Button>}
        {!row.paid && row.amount > 0 && <Button type="button" disabled={act.busy} onClick={onPay}>Đã nộp</Button>}
      </>}>
      <div className={s.messageWrap}>
        <pre className={s.message}>
          {text.split("\n").map((line, i) => (
            <span key={i} className={line.startsWith(TOTAL_LABEL) ? s.messageTotal : undefined}>{line}{"\n"}</span>
          ))}
        </pre>
        <aside className={s.qrBox}>
          {qr.state === "ok" ? (qr.img ? <img src={qr.img} alt={`Mã QR chuyển khoản ${money(qr.amount)} cho ${row.studentName}`} className={s.qrImg} /> : <div className={s.qrImg} aria-busy="true" />)
            : qr.state === "nobank" ? <p className={s.muted}>Chưa có tài khoản nhận học phí. Admin nhập ở Cài đặt để có mã QR.</p>
            : qr.state === "zero" ? <p className={s.muted}>Tháng này không cần đóng nên không có mã QR.</p>
            : <div className={s.qrImg} aria-busy="true" />}
        </aside>
      </div>
      {qr.status && <p className={s.muted} role="status">{qr.status}</p>}
      <p className={s.muted}>Copy nội dung và chép ảnh QR rồi gửi qua Zalo/Messenger. “Đánh dấu đã gửi” chỉ ghi lại trạng thái, không tự gửi tin.</p>
    </Dialog>
  );
}

/** VietQR for the parent: bank, amount and transfer note already filled in. Made in the browser, free. */
function useTuitionQr(row: BillingRow, monthKey: string, bank: (PayeeAccount & { bin: string }) | undefined, centerName: string, enabled: boolean) {
  const [withDebt, setWithDebt] = useState(false);
  const [img, setImg] = useState("");
  const [status, setStatus] = useState("");
  // Only old debt left: the QR is for that debt.
  const amount = row.currentAmount > 0 ? row.currentAmount + (withDebt ? row.previousDebt : 0) : row.previousDebt;
  const note = transferNote(row.studentName, monthKey);
  const state: "loading" | "nobank" | "zero" | "ok" = !enabled ? "loading" : !bank?.bankName ? "nobank" : amount <= 0 ? "zero" : "ok";
  useEffect(() => {
    if (state !== "ok" || !bank) return;
    let live = true;
    setImg("");
    drawTuitionQr({
      payload: vietqrPayload({ bin: bank.bin, account: bank.account, amount, note }), amount, note,
      bankName: bank.bankName, account: bank.account, holder: bank.holder,
      studentName: row.studentName, monthText: monthLabel(monthKey).replace(/^Tháng/, "tháng"), centerName,
    }).then((u) => live && setImg(u)).catch(() => live && setStatus("Không tạo được mã QR."));
    return () => { live = false; };
  }, [state, bank?.bin, bank?.account, bank?.holder, bank?.bankName, amount, note, row.studentName, monthKey, centerName]); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    state, img, amount, withDebt, setWithDebt, status,
    canAddDebt: state === "ok" && row.previousDebt > 0 && row.currentAmount > 0,
    fileName: `QR hoc phi ${note.replace(/^HP /, "")}.png`,
    copy: async () => {
      const r = await copyImage(img);
      setStatus(r === "ok" ? "Đã chép ảnh QR, dán vào Zalo bằng Ctrl+V." : "Trình duyệt không cho chép ảnh, hãy bấm Tải ảnh QR.");
    },
  };
}

export function MaterialDialog({ row, monthKey, onClose, onChanged }: { row: BillingRow; monthKey: string; onClose: () => void; onChanged: (m: string) => void }) {
  const [fee, setFee] = useState(String(row.materialFee || 0));
  const [note, setNote] = useState(row.materialNote || "");
  const act = useAction();
  async function submit() {
    const n = Number(fee.replace(/[^\d]/g, ""));
    if (!Number.isFinite(n) || n < 0) return act.setError("Tiền học liệu không hợp lệ.");
    const ok = await act.run(() => apiPost("/api/tuition/status", { studentId: row.studentId, monthKey, action: "material", materialFee: n, materialNote: note.trim() }));
    if (ok) onChanged(`Đã lưu tiền học liệu của ${row.studentName}.`);
  }
  return (
    <Dialog title={`Tiền học liệu · ${row.studentName}`} subtitle={monthLabel(monthKey)} onClose={onClose} busy={act.busy} error={act.error} size="sm"
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={submit} disabled={act.busy}>{act.busy ? "Đang lưu…" : "Lưu học liệu"}</Button>
      </>}>
      <form className={formGridClass} onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Số tiền (đ)"><input inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="VD: 120000" /></Field>
        <Field label="Học phí tháng"><input value={money(row.tuitionAmount)} disabled /></Field>
        <Field label="Ghi chú" full><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="VD: Sách + photo đề tháng này" /></Field>
        <button type="submit" hidden aria-hidden />
      </form>
      <p className={s.muted}>Tính riêng theo từng học sinh và từng tháng. Nhập 0 nếu tháng này không thu học liệu.{row.sent ? " Hóa đơn đã gửi sẽ được cập nhật theo số mới." : ""}</p>
    </Dialog>
  );
}

export function AdjustmentDialog({ row, monthKey, onClose, onChanged }: { row: BillingRow; monthKey: string; onClose: () => void; onChanged: (m: string) => void }) {
  const item = (row.adjustmentItems || [])[0];
  const locked = row.sent || row.paid || item?.status === "included";
  const [count, setCount] = useState(String(item?.sessionCount ?? 0));
  const [price, setPrice] = useState(String(item?.unitPrice ?? 0));
  const [target, setTarget] = useState(item?.targetMonth || monthKey);
  const [note, setNote] = useState(item?.note || "");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const act = useAction();
  if (!item) return null;
  const patch = (body: object, msg: string) => act.run(() => apiPatch(`/api/tuition/adjustments/${encodeURIComponent(item.id)}`, body)).then((ok) => ok && onChanged(msg));
  async function save() {
    const c = Number(count), p = Number(price.replace(/[^\d]/g, ""));
    if (!Number.isInteger(c) || c < 0 || c > 100) return act.setError("Số buổi không hợp lệ.");
    if (!Number.isFinite(p) || p < 0) return act.setError("Đơn giá không hợp lệ.");
    await patch({ action: "update", sessionCount: c, unitPrice: p, targetMonth: target, note: note.trim() }, "Đã cập nhật khoản học phí phát sinh.");
  }
  return (
    <Dialog title={`Học phí phát sinh · ${row.studentName}`} subtitle={adjustmentText(item)} onClose={onClose} busy={act.busy} error={act.error}
      footer={locked ? <Button variant="ghost" type="button" onClick={onClose}>Đóng</Button> : <>
        <Button variant="ghost" type="button" disabled={act.busy}
          onClick={() => (confirmCancel ? patch({ action: "cancel" }, "Đã bỏ khoản học phí phát sinh.") : setConfirmCancel(true))}>
          {confirmCancel ? "Xác nhận không tính" : "Không tính khoản này"}
        </Button>
        <Button type="button" onClick={save} disabled={act.busy}>{act.busy ? "Đang lưu…" : "Lưu thay đổi"}</Button>
      </>}>
      {locked && <p className={dangerClass}>Hóa đơn tháng này đã gửi hoặc đã nộp. Bỏ trạng thái gửi/nộp trước khi sửa khoản phát sinh.</p>}
      {confirmCancel && <p className={noticeClass}>Khoản này sẽ bị loại khỏi hóa đơn. Bấm lần nữa để xác nhận.</p>}
      <div className={formGridClass}>
        <Field label="Số buổi"><input type="number" min={0} max={100} value={count} disabled={locked} onChange={(e) => setCount(e.target.value)} /></Field>
        <Field label="Đơn giá / buổi (đ)"><input inputMode="numeric" value={price} disabled={locked} onChange={(e) => setPrice(e.target.value)} /></Field>
        <Field label="Tháng thu"><input type="month" value={target} disabled={locked} onChange={(e) => setTarget(e.target.value)} /></Field>
        <Field label="Thành tiền"><input value={money((Number(count) || 0) * (Number(price.replace(/[^\d]/g, "")) || 0))} disabled /></Field>
        <Field label="Ghi chú" full><input value={note} disabled={locked} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
      </div>
    </Dialog>
  );
}

export function BulkSentDialog({ rows, monthKey, label, onClose, onChanged }: { rows: BillingRow[]; monthKey: string; label: string; onClose: () => void; onChanged: (m: string) => void }) {
  const act = useAction();
  async function submit() {
    const ok = await act.run(() => apiPost("/api/tuition/status/bulk", { monthKey, action: "sent", items: rows.map((r) => ({ studentId: r.studentId })) }));
    if (ok) onChanged(`Đã đánh dấu đã gửi cho ${rows.length} học sinh.`);
  }
  return (
    <Dialog title="Đánh dấu đã gửi học phí" subtitle={label} onClose={onClose} busy={act.busy} error={act.error} size="sm"
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={submit} disabled={act.busy}>{act.busy ? "Đang lưu…" : `Đánh dấu ${rows.length} học sinh`}</Button>
      </>}>
      <p className={noticeClass}>Ghi lại là đã gửi học phí {monthLabel(monthKey).toLowerCase()} cho {rows.length} học sinh chưa gửi. Hệ thống không tự gửi tin nhắn. Khoản phát sinh của các em sẽ được khóa vào hóa đơn.</p>
    </Dialog>
  );
}

/** "Đã nộp" for a student with old debt: this month only, or this month and the old months too. */
export function PayDialog({ row, monthKey, onClose, onChanged }: { row: BillingRow; monthKey: string; onClose: () => void; onChanged: (m: string) => void }) {
  const act = useAction();
  const pay = (withDebt: boolean) =>
    act.run(() => apiPost("/api/tuition/status", { studentId: row.studentId, monthKey, action: "paid", ...(withDebt ? {} : { monthKeys: [monthKey] }) }))
      .then((ok) => ok && onChanged(withDebt
        ? `${row.studentName}: đã nộp ${monthLabel(monthKey).toLowerCase()} và nợ cũ (${money(row.currentAmount + row.previousDebt)}).`
        : `${row.studentName}: đã nộp ${monthLabel(monthKey).toLowerCase()} (${money(row.currentAmount)}). Nợ cũ vẫn giữ.`));
  return (
    <Dialog title={`Đã nộp · ${row.studentName}`} subtitle={monthLabel(monthKey)} onClose={onClose} busy={act.busy} error={act.error} size="sm"
      footer={<>
        {row.currentAmount > 0 && <Button variant="ghost" type="button" disabled={act.busy} onClick={() => pay(false)}>Chỉ tháng này ({money(row.currentAmount)})</Button>}
        <Button type="button" disabled={act.busy} onClick={() => pay(true)}>Cả nợ cũ ({money(row.currentAmount + row.previousDebt)})</Button>
      </>}>
      <p className={noticeClass}>Em còn nợ cũ {money(row.previousDebt)} ({arrearsText(row)}). Phụ huynh đã nộp những khoản nào?</p>
    </Dialog>
  );
}

export function BulkPaidDialog({ rows, monthKey, mode, onClose, onChanged }: { rows: BillingRow[]; monthKey: string; mode: "paid" | "unpaid"; onClose: () => void; onChanged: (m: string) => void }) {
  const act = useAction();
  const [includeDebt, setIncludeDebt] = useState(false);
  const debtors = rows.filter((r) => r.previousDebt > 0);
  const total = rows.reduce((sum, r) => sum + r.currentAmount + (includeDebt ? r.previousDebt : 0), 0);
  async function submit() {
    const ok = await act.run(() => apiPost("/api/tuition/status/bulk", {
      monthKey, action: mode, items: rows.map((r) => ({ studentId: r.studentId })), ...(mode === "paid" ? { includeArrears: includeDebt } : {}),
    }));
    if (ok) onChanged(mode === "paid" ? `Đã đánh dấu đã nộp cho ${rows.length} học sinh.` : `Đã hủy trạng thái đã nộp của ${rows.length} học sinh.`);
  }
  return (
    <Dialog title={mode === "paid" ? "Đã nộp tất cả" : "Hủy nộp tất cả"} subtitle={monthLabel(monthKey)} onClose={onClose} busy={act.busy} error={act.error} size="sm"
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Không</Button>
        <Button type="button" onClick={submit} disabled={act.busy}>
          {act.busy ? "Đang lưu…" : mode === "paid" ? `Xác nhận đã nộp ${rows.length} học sinh` : `Xác nhận hủy nộp ${rows.length} học sinh`}
        </Button>
      </>}>
      {mode === "paid" ? (
        <>
          <p className={noticeClass}>
            Đánh dấu <b>{rows.length}</b> học sinh chưa nộp trong danh sách đang hiển thị là đã nộp {monthLabel(monthKey).toLowerCase()}, tổng <b>{money(total)}</b>.
          </p>
          {debtors.length > 0 && (
            <label className={s.checkLine}>
              <input type="checkbox" checked={includeDebt} onChange={(e) => setIncludeDebt(e.target.checked)} />
              <span>Tính cả nợ cũ là đã nộp ({debtors.length} em, {money(debtors.reduce((n, r) => n + r.previousDebt, 0))})</span>
            </label>
          )}
        </>
      ) : (
        <p className={dangerClass}>
          Bỏ trạng thái đã nộp {monthLabel(monthKey).toLowerCase()} của <b>{rows.length}</b> học sinh trong danh sách đang hiển thị.
          Các tháng nợ cũ đã được tính nộp cùng lúc trước đó vẫn giữ là đã nộp.
        </p>
      )}
    </Dialog>
  );
}

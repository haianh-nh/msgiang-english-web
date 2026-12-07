"use client";

import { Field, formGridClass, noticeClass } from "@/components/ui/Dialog";
import { apiPost, apiPut } from "@/lib/client/api";

export type PayDraft = {
  payType: "fixed" | "hourly"; baseSalary: string; hourlyRate: string; from: "prev" | "this" | "next";
  /** Already has a rate: a first rate always starts at the first payroll month. */
  hasRate: boolean;
  bankName: string; accountNumber: string; accountName: string; qrFile: File | null; qrUrl: string;
  /** Rate inputs touched: only then is a new rate saved. */
  payTouched: boolean;
};
export const emptyPay = (): PayDraft => ({ payType: "hourly", baseSalary: "", hourlyRate: "", from: "this", bankName: "", accountNumber: "", accountName: "", qrFile: null, qrUrl: "", payTouched: false, hasRate: false });

export function draftFromProfile(p: any): PayDraft {
  const last = (p?.rates || []).at(-1);
  return {
    ...emptyPay(),
    payType: last?.payType === "fixed" ? "fixed" : "hourly",
    baseSalary: last?.baseSalary ? String(last.baseSalary) : "",
    hourlyRate: last ? String(last.hourlyRate) : "",
    bankName: p?.bank?.bankName || "", accountNumber: p?.bank?.accountNumber || "", accountName: p?.bank?.accountName || "",
    qrUrl: p?.qrUrl || "", hasRate: !!last,
  };
}

const BANKS = ["Vietcombank", "VietinBank", "BIDV", "Agribank", "Techcombank", "MB Bank", "ACB", "VPBank", "TPBank", "Sacombank", "VIB", "SHB", "HDBank", "OCB", "MSB", "SeABank", "LPBank", "Eximbank", "Nam A Bank", "Bac A Bank", "Timo", "Cake"];
const digits = (v: string) => v.replace(/\D/g, "");
const FIRST_MONTH = "2026-11";
/** "MM/YYYY" of the Vietnam month at an offset from now. */
export function vnMonthText(offset: number) {
  const d = new Date(Date.now() + 7 * 3600_000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + offset);
  const m = d.toISOString().slice(0, 7);
  return { key: m, text: `${m.slice(5)}/${m.slice(0, 4)}` };
}
export const money = (n: number) => `${Math.round(n).toLocaleString("vi-VN")}đ`;

export function payProblem(d: PayDraft): string {
  if (!d.payTouched) return "";
  if (!d.hourlyRate) return "Nhập tiền/giờ.";
  if (d.payType === "fixed" && !Number(d.baseSalary)) return "Nhập lương cứng.";
  return "";
}

/** Uploads the QR (if a new one was picked) then saves pay + bank. Admin only. */
export async function savePay(target: { teacherId?: string | null; userId?: string }, d: PayDraft) {
  let teacherId = target.teacherId || "";
  const bank: any = { bankName: d.bankName, accountNumber: d.accountNumber, accountName: d.accountName };
  const body: any = { teacherId: teacherId || undefined, userId: teacherId ? undefined : target.userId, bank };
  if (d.payTouched) body.pay = { payType: d.payType, baseSalary: Number(d.baseSalary || 0), hourlyRate: Number(d.hourlyRate || 0), from: d.from };
  const saved = await apiPut<{ teacherId: string }>("/api/payroll/profile", body);
  teacherId = saved.teacherId;
  if (d.qrFile) {
    const ext = (d.qrFile.name.split(".").pop() || "").toLowerCase();
    const up = await apiPost<{ path: string; uploadUrl: string }>("/api/payroll/qr-upload", { teacherId, ext, size: d.qrFile.size });
    const res = await fetch(up.uploadUrl, { method: "PUT", body: d.qrFile, headers: { "Content-Type": d.qrFile.type || "image/png" } });
    if (!res.ok) throw new Error("Không tải được ảnh QR lên.");
    await apiPut("/api/payroll/profile", { teacherId, bank: { ...bank, qrPath: up.path } });
  }
  return teacherId;
}

export function PayFields({ value, onChange }: { value: PayDraft; onChange: (v: PayDraft) => void }) {
  const set = (patch: Partial<PayDraft>, pay = false) => onChange({ ...value, ...patch, payTouched: value.payTouched || pay });
  return (
    <fieldset style={{ border: 0, padding: 0, margin: "8px 0 0" }} aria-label="Lương và ngân hàng">
      <legend style={{ fontWeight: 800, marginBottom: 6 }}>Lương &amp; ngân hàng <small>(chỉ Admin)</small></legend>
      <div className={formGridClass}>
        <Field label="Cách tính lương">
          <select value={value.payType} onChange={(e) => set({ payType: e.target.value as PayDraft["payType"] }, true)}>
            <option value="hourly">Theo giờ</option>
            <option value="fixed">Lương cứng</option>
          </select>
        </Field>
        {value.payType === "fixed" && (
          <Field label="Lương cứng / tháng (đ)"><input inputMode="numeric" value={value.baseSalary} onChange={(e) => set({ baseSalary: digits(e.target.value) }, true)} /></Field>
        )}
        <Field label="Tiền / giờ (đ)"><input inputMode="numeric" value={value.hourlyRate} onChange={(e) => set({ hourlyRate: digits(e.target.value) }, true)} /></Field>
        {value.payTouched && value.hasRate && (
          <Field label="Áp dụng">
            <select value={value.from} onChange={(e) => set({ from: e.target.value as PayDraft["from"] })}>
              {vnMonthText(-1).key >= FIRST_MONTH && <option value="prev">Từ tháng trước ({vnMonthText(-1).text}, nếu chưa chốt)</option>}
              <option value="this">Từ tháng này ({vnMonthText(0).text})</option>
              <option value="next">Từ tháng sau ({vnMonthText(1).text})</option>
            </select>
          </Field>
        )}
        {value.payTouched && !value.hasRate && (
          <Field label="Áp dụng"><input readOnly value="Từ tháng 11/2026 (tháng đầu tính lương)" /></Field>
        )}
        <Field label="Ngân hàng">
          <input list="vn-banks" value={value.bankName} onChange={(e) => set({ bankName: e.target.value })} placeholder="Vietcombank" />
          <datalist id="vn-banks">{BANKS.map((b) => <option key={b} value={b} />)}</datalist>
        </Field>
        <Field label="Số tài khoản"><input inputMode="numeric" value={value.accountNumber} onChange={(e) => set({ accountNumber: e.target.value.replace(/[^\d ]/g, "") })} /></Field>
        <Field label="Chủ tài khoản"><input value={value.accountName} onChange={(e) => set({ accountName: e.target.value.toUpperCase() })} placeholder="NGUYEN VAN A" /></Field>
        <Field label="Ảnh QR ngân hàng">
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => set({ qrFile: e.target.files?.[0] || null })} />
        </Field>
      </div>
      {value.qrUrl && !value.qrFile && <p className={noticeClass}>Đã có ảnh QR. Chọn ảnh khác để thay.</p>}
      <p className={noticeClass}>
        {value.payType === "fixed"
          ? "Lương cứng: tiền/giờ dùng để cộng giờ dạy thay, dạy bù, học kèm và trừ giờ nghỉ dạy."
          : "Theo giờ: lương = tổng giờ dạy trong tháng × tiền/giờ."}
      </p>
    </fieldset>
  );
}

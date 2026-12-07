import type { PayItem, PayLine } from "@/lib/payroll/compute";

export type PayrollRow = { teacherId: string; name: string; status: "open" | "closed" | "paid"; line: PayLine; closedAt: string | null; paidAt: string | null };

export const vnd = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("vi-VN")}đ`;
export const hours = (h: number) => `${(Math.round(h * 10) / 10).toLocaleString("vi-VN")} giờ`;
export const monthText = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;
export const dm = (d: string) => d.split("-").reverse().slice(0, 2).join("/");

/** Pay of the lessons other than the base: covering, extra lessons, absences, hourly teaching. */
export const lessonPay = (l: PayLine) => l.items.filter((i) => i.type !== "late").reduce((n, i) => n + i.amount, 0);

export const ITEM_LABEL: Record<PayItem["type"], string> = {
  teach: "Dạy", cover: "Dạy thay", extra: "Dạy bù / học kèm", covered: "Có người dạy thay", absent: "Nghỉ (giáo viên nghỉ)", late: "Phạt điểm danh muộn",
};
export const roleText = (r: PayItem["role"]) => (r === "ta" ? "TA" : "GV");

export const STATUS_TEXT: Record<PayrollRow["status"], string> = { open: "Đang tính", closed: "Đã chốt", paid: "Đã chuyển" };

export function blockers(l: PayLine): string[] {
  const out: string[] = [];
  if (l.missingRate) out.push("Chưa có mức lương");
  if (l.unattended.length) out.push(`${l.unattended.length} buổi chưa điểm danh`);
  return out;
}

export const transferNote = (month: string, name: string) =>
  `Luong T${Number(month.slice(5))}/${month.slice(0, 4)} - ${name}`.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");

export type SlipLine = { label: string; detail: string; amount: number | null };

/** The month as payslip lines: base, teaching by role, cover, extra, absences, penalties, reimbursements, adjustments. */
export function payslipLines(l: PayLine): SlipLine[] {
  const out: SlipLine[] = [];
  const group = (pick: (i: PayItem) => boolean) => {
    const xs = l.items.filter(pick);
    return { n: new Set(xs.map((i) => i.key)).size, h: xs.reduce((a, i) => a + i.hours, 0), amount: xs.reduce((a, i) => a + i.amount, 0) };
  };
  const add = (label: string, g: { n: number; h: number; amount: number }, unit: "buổi" | "lần", paidByBase = false) => {
    if (!g.n) return;
    out.push({ label, detail: `${g.n} ${unit}${g.h ? ` · ${hours(g.h)}` : ""}`, amount: paidByBase ? null : g.amount });
  };
  const fixed = l.payType === "fixed";
  if (l.base) out.push({ label: "Lương cứng", detail: "", amount: l.base });
  add("Dạy chính (GV)", group((i) => i.type === "teach" && i.role === "teacher"), "buổi", fixed);
  add("Trợ giảng / hỗ trợ (TA)", group((i) => i.type === "teach" && i.role === "ta"), "buổi", fixed);
  add("Dạy hộ / dạy thay", group((i) => i.type === "cover"), "buổi");
  add("Dạy thêm (dạy bù, học kèm)", group((i) => i.type === "extra"), "buổi");
  add("Nghỉ dạy (giáo viên nghỉ)", group((i) => i.type === "absent"), "buổi");
  add("Có người dạy thay", group((i) => i.type === "covered"), "buổi");
  add("Phạt điểm danh muộn", group((i) => i.type === "late"), "lần");
  if (l.reimbursementItems.length) out.push({ label: "Ứng tiền mua đồ (hoàn lại)", detail: l.reimbursementItems.map((r) => r.purpose).join(", "), amount: l.reimbursements });
  for (const a of l.adjustmentItems) out.push({ label: `Điều chỉnh: ${a.note}`, detail: "", amount: a.amount });
  return out;
}

/** Plain-text payslip to paste into Zalo or a message. */
export function payslipText(row: PayrollRow, month: string): string {
  const l = row.line;
  const rate = l.rate ? `${l.payType === "fixed" ? "Lương cứng" : "Lương theo giờ"} · ${vnd(l.rate.hourlyRate)}/giờ` : "Chưa có mức lương";
  const lines = payslipLines(l).map((x) => `- ${x.label}${x.detail ? `: ${x.detail}` : ""}${x.amount === null ? " (trong lương cứng)" : ` → ${vnd(x.amount)}`}`);
  return [`PHIẾU LƯƠNG THÁNG ${monthText(month)}`, `Nhân viên: ${row.name}`, rate, `Tổng giờ dạy: ${hours(l.hours)}`, "", ...lines, "", `TỔNG NHẬN: ${vnd(l.total)}`].join("\n");
}

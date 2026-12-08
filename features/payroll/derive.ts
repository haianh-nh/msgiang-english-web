import { rateOfCat, type LessonCat, type PayItem, type PayLine } from "@/lib/payroll/compute";

export type PayrollRow = { teacherId: string; name: string; status: "open" | "closed" | "paid"; line: PayLine; closedAt: string | null; paidAt: string | null };

export const vnd = (n: number) => `${n < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("vi-VN")}đ`;
export const hours = (h: number) => `${(Math.round(h * 10) / 10).toLocaleString("vi-VN")} giờ`;
export const monthText = (m: string) => `${m.slice(5)}/${m.slice(0, 4)}`;
export const dm = (d: string) => d.split("-").reverse().slice(0, 2).join("/");

/** Pay of the lessons other than the base: covering, extra lessons, absences, hourly teaching. */
export const lessonPay = (l: PayLine) => l.items.filter((i) => i.type !== "late").reduce((n, i) => n + i.amount, 0);

export const ITEM_LABEL: Record<PayItem["type"], string> = {
  teach: "Dạy", cover: "Dạy thay", extra: "Ngoài lương cứng", covered: "Có người dạy thay", absent: "Nghỉ (giáo viên nghỉ)", late: "Phạt điểm danh muộn",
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

/** The month as payslip lines: base, regular classes (GV / TA), dạy bù of regular classes, 1-1,
 * tutoring, cover, absences, penalties, reimbursements, adjustments. Lines paid by the hour show
 * the rate used. */
export function payslipLines(l: PayLine): SlipLine[] {
  const out: SlipLine[] = [];
  const catOf = (i: PayItem) => i.cat || "main";
  const group = (pick: (i: PayItem) => boolean) => {
    const xs = l.items.filter(pick);
    return { n: new Set(xs.map((i) => i.key)).size, h: xs.reduce((a, i) => a + i.hours, 0), amount: xs.reduce((a, i) => a + i.amount, 0) };
  };
  const add = (label: string, g: { n: number; h: number; amount: number }, unit: "buổi" | "lần", opts: { inBase?: boolean; rate?: number } = {}) => {
    if (!g.n) return;
    const rate = opts.rate && g.h && !l.missingRate ? ` × ${vnd(opts.rate)}` : "";
    out.push({ label, detail: `${g.n} ${unit}${g.h ? ` · ${hours(g.h)}${opts.inBase ? "" : rate}` : ""}`, amount: opts.inBase ? null : g.amount });
  };
  const fixed = l.payType === "fixed";
  const r = (cat: LessonCat) => rateOfCat(l.rate, cat);
  if (l.base) out.push({ label: "Lương cứng", detail: "", amount: l.base });
  add("Lớp chính (GV)", group((i) => i.type === "teach" && catOf(i) === "main" && i.role === "teacher"), "buổi", { inBase: fixed, rate: r("main") });
  add("Lớp chính (TA)", group((i) => i.type === "teach" && catOf(i) === "main" && i.role === "ta"), "buổi", { inBase: fixed, rate: r("main") });
  add("Dạy bù lớp chính", group((i) => i.type === "extra" && catOf(i) === "main"), "buổi", { rate: r("main") });
  add("Dạy 1-1", group((i) => (i.type === "teach" || i.type === "extra") && catOf(i) === "one_on_one"), "buổi", { rate: r("one_on_one") });
  add("Dạy học kèm", group((i) => (i.type === "teach" || i.type === "extra") && catOf(i) === "tutoring"), "buổi", { rate: r("tutoring") });
  add("Dạy hộ / dạy thay", group((i) => i.type === "cover"), "buổi");
  add("Nghỉ dạy (giáo viên nghỉ)", group((i) => i.type === "absent"), "buổi");
  add("Có người dạy thay", group((i) => i.type === "covered"), "buổi");
  add("Phạt điểm danh muộn", group((i) => i.type === "late"), "lần");
  if (l.reimbursementItems.length) out.push({ label: "Ứng tiền mua đồ (hoàn lại)", detail: l.reimbursementItems.map((x) => x.purpose).join(", "), amount: l.reimbursements });
  for (const a of l.adjustmentItems) out.push({ label: `Điều chỉnh: ${a.note}`, detail: "", amount: a.amount });
  return out;
}

/** Plain-text payslip to paste into Zalo or a message. */
export function payslipText(row: PayrollRow, month: string): string {
  const l = row.line;
  const rate = ratesText(l);
  const lines = payslipLines(l).map((x) => `- ${x.label}${x.detail ? `: ${x.detail}` : ""}${x.amount === null ? " (trong lương cứng)" : ` → ${vnd(x.amount)}`}`);
  return [`PHIẾU LƯƠNG THÁNG ${monthText(month)}`, `Nhân viên: ${row.name}`, rate, `Tổng giờ dạy: ${hours(l.hours)}`, "", ...lines, "", `TỔNG NHẬN: ${vnd(l.total)}`].join("\n");
}

/** "Lớp chính 150.000đ/giờ, 1-1 250.000đ/giờ, học kèm 180.000đ/giờ" (kinds without their own rate say "như lớp chính"). */
export function ratesText(l: PayLine): string {
  if (!l.rate) return "Chưa có mức lương";
  const r = l.rate;
  const own = (v: number | null | undefined) => (v == null ? "như lớp chính" : `${vnd(v)}/giờ`);
  return `${l.payType === "fixed" ? "Lương cứng" : "Lương theo giờ"}. Lớp chính ${vnd(r.hourlyRate)}/giờ, 1-1 ${own(r.oneOnOneRate)}, học kèm ${own(r.tutoringRate)}`;
}

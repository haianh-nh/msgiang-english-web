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

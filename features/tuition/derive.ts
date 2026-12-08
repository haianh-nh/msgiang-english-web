import { transferNote } from "@/lib/vietqr";
// Tuition screen rules, ported from public/v15/modules/tuition.js and app.js
// (baseBillingRows, filteredBillingRows, groupBillingRowsByClass, tuitionMessageText).
import { matches } from "@/features/makeup/derive";
import { sortByGrade } from "@/features/classes/derive";

export type AdjustmentItem = {
  id: string; type?: string; sourceMonth?: string; targetMonth?: string; enrollmentStartDate?: string;
  sessionCount?: number; unitPrice?: number; amount?: number; note?: string; status?: string;
};
export type Rollup = {
  classId?: string; plannedSessions: number; unitPrice: number; tuitionAmount: number; materialFee: number; materialNote?: string;
  adjustmentAmount: number; adjustmentItems?: AdjustmentItem[]; creditAmount: number; creditItems?: { amount: number; sourceSessionKey?: string }[];
  currentAmount: number; previousDebt: number; arrearsMonths?: { monthKey: string; amount: number }[]; amount: number;
  billingEligible?: boolean; regularStartMonth?: string;
};
export type TuitionState = {
  monthKey: string; unitPrice: number; rollups: Record<string, Rollup>;
  payments?: Record<string, { paid?: boolean } | undefined>; tuitionMessages?: Record<string, { sent?: boolean } | undefined>;
};
type Cls = { id: string; name: string; students?: { id: string; name: string; parentName?: string; parentPhone?: string }[] };

export type BillingRow = Rollup & {
  studentId: string; studentName: string; contact: string; classId: string; className: string; paid: boolean; sent: boolean;
};

export const money = (n: number) => new Intl.NumberFormat("vi-VN").format(Math.round(Number(n || 0))) + "đ";
export const monthLabel = (m: string) => (m ? `Tháng ${m.slice(5)}/${m.slice(0, 4)}` : "");

/** One row per student the server bills this month, named from the class list. */
export function billingRows(state: TuitionState | undefined, classes: Cls[]): BillingRow[] {
  if (!state) return [];
  const where = new Map<string, { cls: Cls; st: NonNullable<Cls["students"]>[number] }>();
  for (const c of classes) for (const st of c.students || []) where.set(st.id, { cls: c, st });
  const rows: BillingRow[] = [];
  for (const [sid, r] of Object.entries(state.rollups || {})) {
    const hit = where.get(sid);
    const cls = (r.classId && classes.find((c) => c.id === r.classId)) || hit?.cls;
    if (!hit || !cls) continue; // a student no longer in any class cannot be named
    const key = `${state.monthKey}_${sid}`;
    rows.push({
      ...r, studentId: sid, studentName: hit.st.name, contact: [hit.st.parentName, hit.st.parentPhone].filter(Boolean).join(" · "),
      classId: cls.id, className: cls.name, paid: !!state.payments?.[key]?.paid, sent: !!state.tuitionMessages?.[key]?.sent,
    });
  }
  return rows.sort((a, b) => a.className.localeCompare(b.className, "vi", { numeric: true }) || a.studentName.localeCompare(b.studentName, "vi"));
}

export type StatusFilter = "all" | "paid" | "unpaid" | "unsent";
export function filterRows(rows: BillingRow[], q: string, status: StatusFilter) {
  return rows.filter((r) =>
    matches(q, r.studentName, r.className, r.contact) &&
    (status === "paid" ? r.paid : status === "unpaid" ? !r.paid && r.currentAmount > 0 : status === "unsent" ? !r.sent && r.currentAmount > 0 : true));
}

export function groupByClass(rows: BillingRow[]) {
  // "total" is this month's tuition only; old debt is kept apart (column "Nợ cũ").
  const map = new Map<string, { classId: string; className: string; items: BillingRow[]; total: number; debt: number; paid: number; sent: number }>();
  for (const r of rows) {
    if (!map.has(r.classId)) map.set(r.classId, { classId: r.classId, className: r.className, items: [], total: 0, debt: 0, paid: 0, sent: 0 });
    const g = map.get(r.classId)!;
    g.items.push(r);
    g.total += r.currentAmount;
    g.debt += r.previousDebt;
    if (r.paid) g.paid++;
    if (r.sent) g.sent++;
  }
  // Same class order as the Lớp học page: by grade, other classes (1-1, …) last.
  return sortByGrade([...map.values()].map((g) => ({ ...g, name: g.className }))).map(({ name: _n, ...g }) => g);
}

export function totals(rows: BillingRow[]) {
  const paidRows = rows.filter((r) => r.paid);
  return {
    // Month totals exclude old debt, which is reported on its own.
    total: rows.reduce((s, r) => s + r.currentAmount, 0),
    paidTotal: paidRows.reduce((s, r) => s + r.currentAmount, 0),
    paidCount: paidRows.length,
    adjustment: rows.reduce((s, r) => s + r.adjustmentAmount, 0),
    credit: rows.reduce((s, r) => s + r.creditAmount, 0),
    debt: rows.reduce((s, r) => s + r.previousDebt, 0),
  };
}

export const arrearsText = (r: Rollup) => (r.arrearsMonths || []).map((x) => `${monthLabel(x.monthKey)}: ${money(x.amount)}`).join("; ");
export const adjustmentText = (x: AdjustmentItem) => `${monthLabel(x.sourceMonth || "")}: ${x.sessionCount || 0} buổi × ${money(x.unitPrice || 0)} = ${money(x.amount || 0)}`;

export const PAYMENT_INFO = `Thông tin chuyển khoản:
Ngân hàng Techcombank Hà Thành
STK: 4246388338
CTK: CAO HUONG GIANG`;

/** The account from Settings, used for the message and the VietQR code. */
export type PayeeAccount = { bankName: string; account: string; holder: string };
const paymentInfo = (b?: PayeeAccount) => (b ? `Thông tin chuyển khoản:\nNgân hàng ${b.bankName}\nSTK: ${b.account}\nCTK: ${b.holder}` : PAYMENT_INFO);

/**
 * Plain Vietnamese capitals. The old message used "mathematical bold" letters with separate
 * combining accents, which many phones and Zalo draw with misplaced accents or boxes.
 */
export const TOTAL_LABEL = "TỔNG CẦN ĐÓNG";

/** Message sent to parents; same wording as the old app. */
export function messageText(r: BillingRow, monthKey: string, bank?: PayeeAccount) {
  const lines: string[] = [];
  if (r.tuitionAmount > 0) lines.push(`- Học phí tháng: ${money(r.tuitionAmount)}`);
  const adj = (r.adjustmentItems || []).filter((x) => Number(x.amount || 0) > 0)
    .map((x) => `- Học phí phát sinh ${monthLabel(x.sourceMonth || "").toLowerCase()}: ${x.sessionCount || 0} buổi × ${money(x.unitPrice || 0)} = ${money(x.amount || 0)}`);
  if (adj.length) lines.push(...adj);
  else if (r.adjustmentAmount > 0) lines.push(`- Học phí phát sinh: ${money(r.adjustmentAmount)}`);
  if (r.materialFee > 0) lines.push(`- Tiền học liệu: ${money(r.materialFee)}${r.materialNote ? ` (${r.materialNote})` : ""}`);
  if (r.creditAmount > 0) lines.push(`- Khấu trừ từ tháng trước: ${money(r.creditAmount)}`);
  const details = lines.length ? `${lines.join("\n")}\n` : "";
  // The total is this month's tuition only; old debt is a separate line after it.
  const debt = r.previousDebt > 0 ? `\nCông nợ cũ chưa nộp: ${money(r.previousDebt)} (${arrearsText(r)})\n` : "";
  return `Kính gửi phụ huynh bé ${r.studentName},

Trung tâm Ms.Giang English gửi thông tin học phí ${monthLabel(monthKey).toLowerCase()} của bé:
- Lớp: ${r.className}
- Số buổi dự kiến trong tháng: ${r.plannedSessions || 0} buổi
${details}${TOTAL_LABEL}: ${money(r.currentAmount)}
${debt}
Phụ huynh vui lòng kiểm tra và thanh toán đúng hạn. Xin cảm ơn!

${paymentInfo(bank)}
Nội dung chuyển khoản: ${transferNote(r.studentName, monthKey)}

Ms.Giang English`;
}

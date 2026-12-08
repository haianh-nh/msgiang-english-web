import { describe, expect, it } from "vitest";
import { billingRows, filterRows, groupByClass, messageText, money, totals, type TuitionState } from "@/features/tuition/derive";

const base = { plannedSessions: 9, unitPrice: 70000, tuitionAmount: 630000, materialFee: 0, adjustmentAmount: 0, creditAmount: 0, currentAmount: 630000, previousDebt: 0, amount: 630000 };
const state: TuitionState = {
  monthKey: "2026-12", unitPrice: 70000,
  rollups: {
    s1: { ...base, classId: "c1", creditAmount: 70000, currentAmount: 560000, previousDebt: 630000, amount: 1190000, arrearsMonths: [{ monthKey: "2026-11", amount: 630000 }] },
    s2: { ...base, classId: "c1", materialFee: 120000, materialNote: "Sách", currentAmount: 750000, amount: 750000 },
    s3: { ...base, classId: "c2", plannedSessions: 0, tuitionAmount: 0, currentAmount: 0, amount: 0, billingEligible: false, regularStartMonth: "2027-01" },
    gone: { ...base },
  },
  payments: { "2026-12_s2": { paid: true } },
  tuitionMessages: { "2026-12_s1": { sent: true } },
};
const classes = [
  { id: "c2", name: "G3.2", students: [{ id: "s3", name: "Chi" }] },
  { id: "c1", name: "G3.1", students: [{ id: "s2", name: "Bình", parentPhone: "0901" }, { id: "s1", name: "An", parentName: "Mẹ An" }] },
];

describe("tuition derive", () => {
  const rows = billingRows(state, classes);
  it("one row per billed student, sorted by class then name; unknown students skipped", () => {
    expect(rows.map((r) => [r.className, r.studentName, r.paid, r.sent])).toEqual([
      ["G3.1", "An", false, true], ["G3.1", "Bình", true, false], ["G3.2", "Chi", false, false],
    ]);
  });
  it("groups follow the grade order of the Lớp học page", () => {
    const g = groupByClass([{ ...rows[0], classId: "x", className: "Bảo 1-1" }, ...rows]);
    expect(g.map((x) => x.className)).toEqual(["G3.1", "G3.2", "Bảo 1-1"]);
  });
  it("filters and totals", () => {
    expect(filterRows(rows, "", "unpaid").map((r) => r.studentName)).toEqual(["An"]); // 0đ rows are not "chưa đóng"
    expect(filterRows(rows, "", "unsent").map((r) => r.studentName)).toEqual(["Bình"]);
    expect(filterRows(rows, "me an", "all").map((r) => r.studentName)).toEqual(["An"]);
    // Totals are this month's tuition only (560k + 750k); old debt is reported apart.
    expect(totals(rows)).toMatchObject({ total: 1310000, paidTotal: 750000, paidCount: 1, credit: 70000, debt: 630000 });
    expect(groupByClass(rows).map((g) => [g.className, g.items.length, g.total, g.debt, g.paid, g.sent])).toEqual([["G3.1", 2, 1310000, 630000, 1, 1], ["G3.2", 1, 0, 0, 0, 0]]);
  });
  it("parent message keeps the old wording", () => {
    const text = messageText(rows[0], "2026-12");
    expect(text).toContain("Kính gửi phụ huynh bé An,");
    expect(text).toContain("thông tin học phí tháng 12/2026 của bé");
    expect(text).toContain("- Khấu trừ từ tháng trước: 70.000đ");
    // Old debt sits under this month's lines and is counted in the total.
    expect(text).toContain("- Khấu trừ từ tháng trước: 70.000đ\n- Công nợ cũ chưa nộp: 630.000đ (Tháng 11/2026: 630.000đ)\nTỔNG CẦN ĐÓNG: 1.190.000đ\n");
    // Only ordinary, precomposed Vietnamese letters: no "mathematical" letters, no loose combining accents.
    expect(/[\u{1D400}-\u{1D7FF}]/u.test(text)).toBe(false);
    expect(text).toBe(text.normalize("NFC"));
    expect(messageText(rows[1], "2026-12")).toContain("- Tiền học liệu: 120.000đ (Sách)");
    expect(money(1234567.6)).toBe("1.234.568đ");
  });
  it("message names the account from Settings and the same transfer note as the QR", () => {
    const text = messageText(rows[0], "2026-12", { bankName: "Vietcombank", account: "0123456789", holder: "NGUYEN VAN A" });
    expect(text).toContain("Ngân hàng Vietcombank\nSTK: 0123456789\nCTK: NGUYEN VAN A");
    expect(text).toContain("Nội dung chuyển khoản: HP T12 AN");
    // Without Settings it keeps the center's current account.
    expect(messageText(rows[0], "2026-12")).toContain("STK: 4246388338");
  });
});

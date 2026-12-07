import { describe, expect, it } from "vitest";
import { payslipLines, payslipText } from "@/features/payroll/derive";

const it_ = (o: any) => ({ key: o.key || `k${Math.random()}`, date: "2026-11-03", start: "17:00", end: "18:30", className: "G3.1", role: "teacher", type: "teach", hours: 1.5, amount: 0, ...o });
const fixed = {
  teacherId: "t1", rate: { hourlyRate: 150000 }, payType: "fixed", base: 15000000, hours: 9.5, penalties: 50000, reimbursements: 230000, adjustments: -100000, total: 15155000,
  unattended: [], missingRate: false,
  reimbursementItems: [{ id: "r", amount: 230000, purpose: "Giấy in" }], adjustmentItems: [{ id: "a", amount: -100000, note: "Ứng trước" }],
  items: [
    it_({ key: "a" }), it_({ key: "b" }), it_({ key: "c", role: "ta" }),
    it_({ key: "d", type: "cover", amount: 225000 }),
    it_({ key: "e", type: "extra", hours: 0.5, amount: 75000 }),
    it_({ key: "f", type: "absent", hours: 0, amount: -225000 }),
    it_({ key: "g", type: "covered", hours: 0, amount: -225000 }),
    it_({ key: "a", type: "late", hours: 0, amount: -50000 }),
  ],
} as any;

describe("payslip", () => {
  it("groups the month into lines a staff member can read", () => {
    const rows = payslipLines(fixed);
    const by = (label: string) => rows.find((r) => r.label === label);
    expect(by("Lương cứng")).toMatchObject({ amount: 15000000 });
    expect(by("Dạy chính (GV)")).toMatchObject({ detail: "2 buổi · 3 giờ", amount: null });
    expect(by("Trợ giảng / hỗ trợ (TA)")).toMatchObject({ detail: "1 buổi · 1,5 giờ", amount: null });
    expect(by("Dạy hộ / dạy thay")).toMatchObject({ detail: "1 buổi · 1,5 giờ", amount: 225000 });
    expect(by("Dạy thêm (dạy bù, học kèm)")).toMatchObject({ amount: 75000 });
    expect(by("Nghỉ dạy (giáo viên nghỉ)")).toMatchObject({ detail: "1 buổi", amount: -225000 });
    expect(by("Có người dạy thay")).toMatchObject({ amount: -225000 });
    expect(by("Phạt điểm danh muộn")).toMatchObject({ detail: "1 lần", amount: -50000 });
    expect(by("Ứng tiền mua đồ (hoàn lại)")).toMatchObject({ detail: "Giấy in", amount: 230000 });
    expect(by("Điều chỉnh: Ứng trước")).toMatchObject({ amount: -100000 });
  });

  it("an hourly person's teaching is paid by the hour", () => {
    const rows = payslipLines({ ...fixed, payType: "hourly", base: 0, items: [it_({ amount: 225000 }), it_({ amount: 225000 })], reimbursementItems: [], adjustmentItems: [] });
    expect(rows.find((r) => r.label === "Lương cứng")).toBeUndefined();
    expect(rows.find((r) => r.label === "Dạy chính (GV)")).toMatchObject({ amount: 450000 });
  });

  it("text version for sending, with the total", () => {
    const t = payslipText({ teacherId: "t1", name: "Ms. Kate", status: "closed", closedAt: null, paidAt: null, line: fixed }, "2026-11");
    expect(t).toContain("PHIẾU LƯƠNG THÁNG 11/2026");
    expect(t).toContain("Ms. Kate");
    expect(t).toContain("Dạy hộ / dạy thay: 1 buổi · 1,5 giờ → 225.000đ");
    expect(t).toContain("TỔNG NHẬN: 15.155.000đ");
  });
});

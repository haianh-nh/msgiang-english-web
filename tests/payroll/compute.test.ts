import { describe, expect, it } from "vitest";
import { computePayroll, type Lesson, type PayrollInput } from "@/lib/payroll/compute";

const NOW = Date.parse("2026-12-20T12:00:00+07:00");
const L = (o: Partial<Lesson>): Lesson => ({
  key: "k", date: "2026-12-08", start: "17:00", end: "18:30", kind: "regular", teacherId: "t1", taId: null,
  sub: {}, cancelled: null, firstSavedAt: "2026-12-08T11:00:00Z", attended: true, className: "G3.1", ...o,
});
const base = (o: Partial<PayrollInput>): PayrollInput => ({
  month: "2026-12", nowMs: NOW, lessons: [], rates: [], penalty: { amount: 0, from: "2026-12-08" }, reimbursements: [], adjustments: [], ...o,
});
const hourly = (id: string, rate = 100000) => ({ teacherId: id, payType: "hourly" as const, baseSalary: 0, hourlyRate: rate, effectiveMonth: "2026-11" });
const fixed = (id: string, b = 8000000, rate = 120000) => ({ teacherId: id, payType: "fixed" as const, baseSalary: b, hourlyRate: rate, effectiveMonth: "2026-11" });

describe("computePayroll", () => {
  it("hourly: hours × rate", () => {
    const r = computePayroll(base({ rates: [hourly("t1")], lessons: [L({ key: "a" }), L({ key: "b" }), L({ key: "c" })] }));
    expect(r.t1.hours).toBe(4.5);
    expect(r.t1.total).toBe(450000);
  });

  it("fixed: own lessons are in the base; covering adds, being covered deducts", () => {
    const r = computePayroll(base({
      rates: [fixed("t1"), fixed("t2")],
      lessons: [L({ key: "a" }), L({ key: "b", sub: { teacher: "t2" } }), L({ key: "c", teacherId: "t2", sub: { teacher: "t1" } })],
    }));
    expect(r.t1.total).toBe(8000000 - 180000 + 180000);
    expect(r.t2.total).toBe(8000000 + 180000 - 180000);
    expect(r.t1.hours).toBe(3);
  });

  it("fixed: cancelled 'teacher' deducts teacher and TA; 'center' does not", () => {
    const r = computePayroll(base({
      rates: [fixed("t1"), fixed("t2", 5000000, 80000)],
      lessons: [L({ key: "a", taId: "t2", cancelled: "teacher", attended: false }), L({ key: "b", taId: "t2", cancelled: "center", attended: false })],
    }));
    expect(r.t1.total).toBe(8000000 - 180000);
    expect(r.t2.total).toBe(5000000 - 120000);
  });

  it("fixed: dạy bù and học kèm add hours × rate", () => {
    const r = computePayroll(base({ rates: [fixed("t1")], lessons: [L({ key: "a", kind: "class_makeup" }), L({ key: "b", kind: "tutoring", start: "17:00", end: "17:30" })] }));
    expect(r.t1.total).toBe(8000000 + 180000 + 60000);
  });

  it("hourly substitute is paid, hourly absentee simply is not", () => {
    const r = computePayroll(base({ rates: [hourly("t1"), hourly("t3", 90000)], lessons: [L({ key: "a", sub: { teacher: "t3" } })] }));
    expect(r.t3.total).toBe(135000);
    expect(r.t1.total).toBe(0);
  });

  it("TA substitution moves the TA hours", () => {
    const r = computePayroll(base({ rates: [hourly("t1"), hourly("t2"), hourly("t4")], lessons: [L({ taId: "t2", sub: { ta: "t4" } })] }));
    expect(r.t4.hours).toBe(1.5);
    expect(r.t2?.hours || 0).toBe(0);
  });

  it("late first save: teacher and TA share the penalty; alone the teacher pays all", () => {
    const late = "2026-12-08T17:30:00Z"; // 00:30 on 9/12 in Vietnam
    const r = computePayroll(base({
      penalty: { amount: 50000, from: "2026-12-08" }, rates: [hourly("t1"), hourly("t2")],
      lessons: [L({ key: "a", taId: "t2", firstSavedAt: late }), L({ key: "b", date: "2026-12-09", firstSavedAt: "2026-12-09T18:00:00Z" })],
    }));
    expect(r.t1.penalties).toBe(25000 + 50000);
    expect(r.t2.penalties).toBe(25000);
    expect(r.t1.total).toBe(300000 - 75000);
  });

  it("no penalty when the first save was on time, or before the start date", () => {
    const r = computePayroll(base({
      penalty: { amount: 50000, from: "2026-12-10" }, rates: [hourly("t1")],
      lessons: [L({ key: "a", date: "2026-12-11", firstSavedAt: "2026-12-11T16:59:00Z" }), L({ key: "b", date: "2026-12-08", firstSavedAt: "2026-12-09T05:00:00Z" })],
    }));
    expect(r.t1.penalties).toBe(0);
  });

  it("past lessons not attended block closing; future ones are not counted yet", () => {
    const r = computePayroll(base({ rates: [hourly("t1")], lessons: [L({ key: "past", attended: false, firstSavedAt: null }), L({ key: "future", date: "2026-12-28", attended: false, firstSavedAt: null })] }));
    expect(r.t1.unattended).toEqual(["past"]);
    expect(r.t1.hours).toBe(1.5);
  });

  it("rate by month, reimbursements, adjustments, missing rate", () => {
    const r = computePayroll(base({
      rates: [hourly("t1", 100000), { ...hourly("t1", 150000), effectiveMonth: "2027-01" }],
      lessons: [L({ key: "a" }), L({ key: "b", teacherId: "t9" })],
      reimbursements: [{ id: "r1", teacherId: "t1", amount: 230000, purpose: "Giấy in" }],
      adjustments: [{ id: "a1", teacherId: "t1", amount: -50000, note: "Đi muộn" }],
    }));
    expect(r.t1.rate?.hourlyRate).toBe(100000);
    expect(r.t1.total).toBe(150000 + 230000 - 50000);
    expect(r.t9.missingRate).toBe(true);
    expect(r.t9.total).toBe(0);
  });

  it("fixed staff with no lessons still get the base", () => {
    expect(computePayroll(base({ rates: [fixed("t1")] })).t1.total).toBe(8000000);
  });
});

describe("separate rates for regular, 1-1 and tutoring lessons", () => {
  const rates3 = (o: any = {}) => ({ teacherId: "t1", payType: "hourly" as const, baseSalary: 0, hourlyRate: 100000, oneOnOneRate: 200000, tutoringRate: 150000, effectiveMonth: "2026-11", ...o });

  it("hourly: each lesson is paid at the rate of its kind, and items carry that kind", () => {
    const r = computePayroll(base({ rates: [rates3()], lessons: [
      L({ key: "a" }),
      L({ key: "b", oneOnOne: true, className: "Danny 1-1" }),
      L({ key: "c", kind: "tutoring", className: "Học kèm G3.1" }),
      L({ key: "d", kind: "class_makeup", oneOnOne: true }),
    ] }));
    expect(r.t1.total).toBe(150000 + 300000 + 225000 + 300000);
    expect(r.t1.items.map((i) => i.cat)).toEqual(["main", "one_on_one", "tutoring", "one_on_one"]);
  });

  it("missing 1-1 / tutoring rates fall back to the regular-class rate", () => {
    const r = computePayroll(base({ rates: [rates3({ oneOnOneRate: null, tutoringRate: null })], lessons: [L({ key: "b", oneOnOne: true }), L({ key: "c", kind: "tutoring" })] }));
    expect(r.t1.total).toBe(300000);
  });

  it("fixed: only regular group lessons are in the base; 1-1 and tutoring are added at their rates; a make-up uses its class's rate", () => {
    const r = computePayroll(base({ rates: [rates3({ payType: "fixed", baseSalary: 8000000 })], lessons: [
      L({ key: "a" }),
      L({ key: "b", oneOnOne: true }),
      L({ key: "c", kind: "tutoring" }),
      L({ key: "m", kind: "class_makeup" }),
    ] }));
    expect(r.t1.total).toBe(8000000 + 300000 + 225000 + 150000);
  });

  it("covering a 1-1 lesson pays the 1-1 rate; the fixed-salary owner loses nothing for a lesson outside the base", () => {
    const r = computePayroll(base({
      rates: [rates3({ payType: "fixed", baseSalary: 8000000 }), rates3({ teacherId: "t2" })],
      lessons: [L({ key: "b", oneOnOne: true, sub: { teacher: "t2" } }), L({ key: "a", sub: { teacher: "t2" } })],
    }));
    expect(r.t2.total).toBe(300000 + 150000);
    expect(r.t1.total).toBe(8000000 - 150000);
  });

  it("a 1-1 lesson cancelled 'Giáo viên nghỉ' deducts nothing from a fixed salary (it was never in the base)", () => {
    const r = computePayroll(base({ rates: [rates3({ payType: "fixed", baseSalary: 8000000 })], lessons: [L({ key: "b", oneOnOne: true, cancelled: "teacher" }), L({ key: "a", cancelled: "teacher" })] }));
    expect(r.t1.total).toBe(8000000 - 150000);
  });
});

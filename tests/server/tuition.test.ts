import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/settings", () => ({ getSettings: async () => ({ tuition_per_session: 70000 }) }));

// Tiny in-memory stand-in for the Supabase query builder (eq / neq / lt / in / or / order).
let tables: Record<string, any[]> = {};
function builder(table: string) {
  let rows = [...(tables[table] || [])];
  const q: any = {
    select: () => q,
    order: () => q,
    eq: (c: string, v: any) => ((rows = rows.filter((r) => r[c] === v)), q),
    neq: (c: string, v: any) => ((rows = rows.filter((r) => r[c] !== v)), q),
    lt: (c: string, v: any) => ((rows = rows.filter((r) => r[c] < v)), q),
    in: (c: string, vs: any[]) => ((rows = rows.filter((r) => vs.includes(r[c]))), q),
    or: () => q,
    range: (a: number, b: number) => ((rows = rows.slice(a, b + 1)), q),
    then: (res: any) => res({ data: rows, error: null }),
  };
  return q;
}
vi.mock("@/lib/supabase", () => ({ supabaseAdmin: () => ({ from: builder }) }));

import { computeTuitionMonth, invoiceSnapshot, snapshotAmount } from "@/lib/server/tuition";

const mon = { day_of_week: 1, start_time: "17:30", end_time: "19:00" };
const thu = { day_of_week: 4, start_time: "17:30", end_time: "19:00" };

beforeEach(() => {
  tables = {
    official_classes: [
      { id: "c1", name: "G3.1", status: "active", start_date: "2026-06-01", end_date: null, official_class_schedules: [mon, thu],
        official_students: [{ id: "s1", status: "active" }, { id: "s2", status: "active", tuition_regular_start_month: "2027-01" }] },
      { id: "c0", name: "G2.1", status: "ended", start_date: "2026-01-01", end_date: "2026-05-30", official_class_schedules: [mon], official_students: [{ id: "s9" }] },
    ],
    official_tuition_status: [
      // October: s1 sent, unpaid (own 630k); someone else paid, so October is a tracked month.
      { student_id: "s1", month_key: "2026-10", paid: false, message_sent: true, material_fee: 0, snapshot: { amount: 630000, currentAmount: 630000 } },
      { student_id: "sx", month_key: "2026-10", paid: true, message_sent: true, material_fee: 0, snapshot: { amount: 630000, currentAmount: 630000 } },
      // November: s1 sent, unpaid, stored total 1.26M includes October's debt; tracked too.
      { student_id: "s1", month_key: "2026-11", paid: false, message_sent: true, material_fee: 0, snapshot: { amount: 1260000, currentAmount: 630000, previousDebt: 630000 } },
      { student_id: "sx", month_key: "2026-11", paid: true, message_sent: false, material_fee: 0, snapshot: null },
    ],
    official_tuition_credits: [{ id: "cr1", student_id: "s1", target_month: "2026-12", status: "active", amount: 70000 }],
    official_tuition_adjustments: [],
  };
});

describe("tuition month", () => {
  it("bills planned lessons, subtracts credits, adds each unpaid month once", async () => {
    const m = await computeTuitionMonth("2026-12");
    const r = m.rollups.s1;
    expect(r.plannedSessions).toBe(9); // Mondays + Thursdays in Dec 2026
    expect(r.tuitionAmount).toBe(630000);
    expect(r.creditAmount).toBe(70000);
    expect(r.currentAmount).toBe(560000);
    expect(r.previousDebt).toBe(1260000); // 630k (Oct) + 630k (Nov), not 630k + 1.26M
    expect(r.arrearsMonths.map((x: any) => x.monthKey)).toEqual(["2026-10", "2026-11"]);
    expect(r.amount).toBe(1820000);
    expect(r.classId).toBe("c1");
  });

  it("a month nobody marked paid is not carried, even if invoices were sent", async () => {
    tables.official_tuition_status.push({ student_id: "s1", month_key: "2026-09", paid: false, message_sent: true, material_fee: 0, snapshot: { amount: 630000, currentAmount: 630000 } });
    const r = (await computeTuitionMonth("2026-12")).rollups.s1;
    expect(r.arrearsMonths.map((x: any) => x.monthKey)).toEqual(["2026-10", "2026-11"]);
  });

  it("in a tracked month every unpaid student owes, sent or not, from that month's own charge", async () => {
    // s1 has no row at all in August; August is tracked because sx paid.
    tables.official_tuition_status.push({ student_id: "sx", month_key: "2026-08", paid: true, message_sent: false, material_fee: 0, snapshot: null });
    const r = (await computeTuitionMonth("2026-12")).rollups.s1;
    expect(r.arrearsMonths.map((x: any) => [x.monthKey, x.amount])).toEqual([["2026-08", 630000], ["2026-10", 630000], ["2026-11", 630000]]);
    // s2 only bills from 2027-01, so it owes nothing for August.
    expect((await computeTuitionMonth("2026-12")).rollups.s2.previousDebt).toBe(0);
  });

  it("a student who joined later does not owe for earlier months", async () => {
    tables.official_classes[0].official_students.push({ id: "s3", status: "active", created_at: "2026-11-03T02:00:00Z" });
    tables.official_tuition_status.push({ student_id: "sx", month_key: "2026-08", paid: true, snapshot: null });
    const r = (await computeTuitionMonth("2026-12")).rollups.s3;
    expect(r.arrearsMonths.map((x: any) => x.monthKey)).toEqual(["2026-11"]);
  });

  it("a student whose billing starts later is listed with 0 lessons; ended classes are left out", async () => {
    const m = await computeTuitionMonth("2026-12");
    expect(m.rollups.s2).toMatchObject({ billingEligible: false, plannedSessions: 0, amount: 0 });
    expect(m.rollups.s9).toBeUndefined();
  });

  it("snapshot amount prefers the month's own charge, also when it is zero", () => {
    expect(snapshotAmount({ snapshot: { amount: 630000, currentAmount: 0 } })).toBe(0);
    expect(snapshotAmount({ snapshot: { amount: 500000 } })).toBe(500000);
    expect(snapshotAmount({ material_fee: 120000, snapshot: null })).toBe(120000);
  });

  it("invoice snapshot keeps only numbers", () => {
    expect(invoiceSnapshot({ amount: 1820000.4, currentAmount: 560000, previousDebt: 1260000, student: { name: "x" } })).toMatchObject({ amount: 1820000, currentAmount: 560000, previousDebt: 1260000 });
  });
});

import { summarizeMonth } from "@/lib/server/tuition";
describe("yearly summary line", () => {
  const r = (o: any) => ({ tuitionAmount: 630000, adjustmentAmount: 0, materialFee: 0, creditAmount: 0, currentAmount: 630000, previousDebt: 0, amount: 630000, ...o });
  it("counts each month's own charge, uses the stored invoice when paid, skips 0đ unpaid students", () => {
    const line = summarizeMonth({
      monthKey: "2026-11",
      rollups: {
        a: r({ previousDebt: 500000, amount: 1130000 }),          // unpaid, carried debt not counted again
        b: r({}),                                                   // paid with invoice of 560k (a credit was applied then)
        c: r({ tuitionAmount: 0, currentAmount: 0, amount: 0 }),  // nothing to pay
        d: r({ materialFee: 120000, currentAmount: 750000, amount: 750000 }),
      },
      payments: { "2026-11_b": { paid: true } },
      tuitionMessages: { "2026-11_a": { sent: true }, "2026-11_b": { sent: true } },
      snapshots: { b: { currentAmount: 560000, tuitionAmount: 630000, creditAmount: 70000 } },
    });
    expect(line).toMatchObject({ students: 3, charges: 630000 + 560000 + 750000, collected: 560000, outstanding: 1380000, paidStudents: 1, sentStudents: 2, materials: 120000, credits: 70000 });
  });
});

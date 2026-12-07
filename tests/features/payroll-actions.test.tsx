import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PayrollActions } from "@/features/payroll/PayrollExtras";

const line = (o = {}) => ({ teacherId: "t1", rate: { hourlyRate: 1 }, payType: "hourly", base: 0, hours: 10, items: [], penalties: 0, reimbursements: 0, adjustments: 0, reimbursementItems: [], adjustmentItems: [], total: 10, unattended: [], missingRate: false, ...o });
const row = (o = {}) => ({ teacherId: "t1", name: "Lan", status: "open", closedAt: null, paidAt: null, line: line(o) }) as any;
const chot = () => screen.getByRole("button", { name: "Chốt" });

describe("Chốt button", () => {
  afterEach(() => vi.useRealTimers());
  it("is disabled, with the reason, while a rate is missing, lessons are unattended or the month is not over", () => {
    vi.useFakeTimers({ now: new Date("2026-12-08T00:30:00+07:00"), toFake: ["Date"] });
    const { rerender } = render(<PayrollActions row={row({ missingRate: true })} month="2026-11" onDone={() => {}} />);
    expect((chot() as HTMLButtonElement).disabled).toBe(true); expect(chot().title).toMatch(/Chưa có mức lương/);
    rerender(<PayrollActions row={row({ unattended: ["k"] })} month="2026-11" onDone={() => {}} />);
    expect(chot().title).toMatch(/chưa điểm danh/);
    rerender(<PayrollActions row={row()} month="2026-12" onDone={() => {}} />);
    expect(chot().title).toMatch(/chưa kết thúc/);
    rerender(<PayrollActions row={row()} month="2026-11" onDone={() => {}} />);
    expect((chot() as HTMLButtonElement).disabled).toBe(false);
  });
});

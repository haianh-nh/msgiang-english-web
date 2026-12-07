import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PayslipDialog } from "@/features/payroll/PayrollExtras";
import { shiftMonth } from "@/features/payroll/PayrollPage";

const line = (o = {}) => ({ teacherId: "t1", rate: { hourlyRate: 150000 }, payType: "hourly", base: 0, hours: 1.5, items: [{ key: "c1|2026-11-03|Tue|17:00-18:30", date: "2026-11-03", start: "17:00", end: "18:30", className: "G3.1", role: "teacher", type: "teach", hours: 1.5, amount: 225000 }], penalties: 0, reimbursements: 0, adjustments: 0, reimbursementItems: [], adjustmentItems: [], total: 225000, unattended: [], missingRate: false, ...o });
const row = (o: any = {}, status = "open") => ({ teacherId: "t1", name: "Lan", status, closedAt: null, paidAt: null, line: line(o) }) as any;
const btn = (name: string) => screen.queryByRole("button", { name }) as HTMLButtonElement | null;

describe("payslip popup", () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("shows the payslip; Chốt lương is disabled with the reason until the month can be closed", () => {
    vi.useFakeTimers({ now: new Date("2026-12-08T00:30:00+07:00"), toFake: ["Date"] });
    const { rerender } = render(<PayslipDialog row={row({ missingRate: true })} month="2026-11" onClose={() => {}} onDone={() => {}} />);
    expect(screen.getByText("PHIẾU LƯƠNG THÁNG 11/2026")).toBeTruthy();
    expect(screen.getByText("Dạy chính (GV)")).toBeTruthy();
    expect(btn("Chốt lương")!.disabled).toBe(true);
    expect(screen.getByText("Chưa có mức lương, chưa chốt được.")).toBeTruthy();
    rerender(<PayslipDialog row={row({ unattended: ["c1|2026-11-03|Tue|17:00-18:30"] })} month="2026-11" onClose={() => {}} onDone={() => {}} />);
    expect(btn("Chốt lương")!.title).toMatch(/1 buổi chưa điểm danh/);
    rerender(<PayslipDialog row={row()} month="2026-12" onClose={() => {}} onDone={() => {}} />);
    expect(btn("Chốt lương")!.title).toMatch(/chưa kết thúc/);
    rerender(<PayslipDialog row={row()} month="2026-11" onClose={() => {}} onDone={() => {}} />);
    expect(btn("Chốt lương")!.disabled).toBe(false);
    expect(btn("Hủy chốt")).toBeNull();
  });

  it("closing calls the API; a closed month offers Hủy chốt and Chuyển tiền instead", async () => {
    const calls: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => { calls.push({ url, method: init?.method }); return new Response(JSON.stringify({ ok: true })); }));
    vi.useFakeTimers({ now: new Date("2026-12-08T00:30:00+07:00"), toFake: ["Date"] });
    const onDone = vi.fn();
    const { rerender } = render(<PayslipDialog row={row()} month="2026-11" onClose={() => {}} onDone={onDone} />);
    await userEvent.click(btn("Chốt lương")!);
    await vi.waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(calls.find((c) => c.url === "/api/payroll/close")?.method).toBe("POST");
    rerender(<PayslipDialog row={row({}, "closed")} month="2026-11" onClose={() => {}} onDone={onDone} />);
    expect(btn("Chốt lương")).toBeNull();
    expect(btn("Hủy chốt")).toBeTruthy();
    expect(btn("Chuyển tiền")).toBeTruthy();
  });
});

describe("month buttons", () => {
  it("move one month across years", () => {
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2027-01", -1)).toBe("2026-12");
    expect(shiftMonth("2027-09", 1)).toBe("2027-10");
  });
});

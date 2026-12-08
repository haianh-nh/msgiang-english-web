import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";

const draw = vi.hoisted(() => vi.fn(async () => "data:image/png;base64,QR"));
const copy = vi.hoisted(() => vi.fn(async () => "ok"));
vi.mock("@/lib/client/qr-card", () => ({ drawTuitionQr: draw }));
vi.mock("@/lib/client/copy-image", () => ({ copyImage: copy }));
import { MessageDialog } from "@/features/tuition/TuitionDialogs";

const row: any = {
  studentId: "s1", studentName: "Nguyễn Phương Anh", className: "GK (2021)", classId: "c1", contact: "", paid: false, sent: false,
  plannedSessions: 8, unitPrice: 150000, tuitionAmount: 1200000, materialFee: 0, adjustmentAmount: 0, creditAmount: 0,
  currentAmount: 1200000, previousDebt: 300000, amount: 1500000, arrearsMonths: [{ monthKey: "2026-11", amount: 300000 }],
};
const settings = { settings: { tuition_bank_bin: "970407", tuition_bank_account: "4246388338", tuition_bank_holder: "CAO HUONG GIANG", center_name: "Ms.Giang English" } };
const open = (r = row) => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(settings))));
  render(<SWRConfig value={{ provider: () => new Map() }}><MessageDialog row={r} monthKey="2026-12" onClose={() => {}} onChanged={() => {}} onPay={() => {}} /></SWRConfig>);
};

describe("VietQR on the tuition message", () => {
  afterEach(() => { draw.mockClear(); copy.mockClear(); vi.unstubAllGlobals(); });

  it("shows a QR for this month's total with the student's transfer note, from the Settings account", async () => {
    open();
    expect(((await screen.findByRole("img", { name: /Mã QR chuyển khoản/ })) as HTMLImageElement).src).toContain("data:image/png");
    const arg = (draw.mock.calls.at(-1) as any[])[0];
    expect(arg).toMatchObject({ amount: 1200000, note: "HP T12 NGUYEN PHUONG ANH", bankName: "Techcombank", account: "4246388338", holder: "CAO HUONG GIANG" });
    expect(arg.payload).toContain("54071200000");
    expect(arg.payload).toContain("0010A000000727");
  });

  it("can include the old debt in the QR amount", async () => {
    const u = userEvent.setup();
    open();
    await screen.findByRole("img", { name: /Mã QR chuyển khoản/ });
    await u.click(screen.getByLabelText(/QR gồm cả công nợ cũ/));
    await vi.waitFor(() => expect((draw.mock.calls.at(-1) as any[])[0]).toMatchObject({ amount: 1500000 }));
  });

  it("copies the QR picture for pasting into Zalo", async () => {
    const u = userEvent.setup();
    open();
    await screen.findByRole("img", { name: /Mã QR chuyển khoản/ });
    await u.click(screen.getByRole("button", { name: "Chép ảnh QR" }));
    expect(copy).toHaveBeenCalledWith("data:image/png;base64,QR");
    expect(await screen.findByText(/Đã chép ảnh QR/)).toBeTruthy();
  });

  it("no QR when nothing is owed", async () => {
    open({ ...row, currentAmount: 0, previousDebt: 0, amount: 0 });
    expect(await screen.findByText("Tháng này không cần đóng nên không có mã QR.")).toBeTruthy();
    expect(draw).not.toHaveBeenCalled();
  });
});

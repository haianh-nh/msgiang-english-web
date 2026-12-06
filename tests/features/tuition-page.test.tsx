import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { TuitionPage } from "@/features/tuition/TuitionPage";

const base = { plannedSessions: 9, unitPrice: 70000, tuitionAmount: 630000, materialFee: 0, adjustmentAmount: 0, creditAmount: 0, currentAmount: 630000, previousDebt: 0, amount: 630000 };
const stateFor = (month: string) => ({
  monthKey: month, unitPrice: 70000,
  rollups: {
    s1: { ...base, classId: "c1", previousDebt: 630000, amount: 1260000, arrearsMonths: [{ monthKey: "2026-11", amount: 630000 }] },
    s2: { ...base, classId: "c1", adjustmentAmount: 210000, amount: 840000, currentAmount: 840000,
      adjustmentItems: [{ id: "adj1", sourceMonth: "2026-11", targetMonth: month, sessionCount: 3, unitPrice: 70000, amount: 210000, status: "pending" }] },
  },
  payments: { [`${month}_s2`]: { paid: true } },
  tuitionMessages: {},
});
const classes = { classes: [{ id: "c1", name: "G3.1", students: [{ id: "s1", name: "An", parentPhone: "0901" }, { id: "s2", name: "Bình" }] }] };

let paidAll = false;
function mockApi() {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const json = (b: unknown) => new Response(JSON.stringify(b));
    if (url.startsWith("/api/tuition/state")) {
      const st: any = stateFor(new URL(url, "http://x").searchParams.get("month")!);
      if (paidAll) st.payments[`${st.monthKey}_s1`] = { paid: true };
      return json(st);
    }
    if (url === "/api/tuition/status/bulk" && JSON.parse(String(init?.body)).action === "paid") paidAll = true;
    if (url === "/api/tuition/status/bulk" && JSON.parse(String(init?.body)).action === "unpaid") paidAll = false;
    if (url === "/api/classes") return json(classes);
    return json({ ok: true });
  }));
  return calls;
}
const renderPage = () => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><TuitionPage today="2026-12-06" /></SWRConfig>);
const sent = (calls: any[], url: string) => calls.filter((c) => c.url === url && c.init?.method === "POST").map((c) => JSON.parse(String(c.init.body)));

describe("TuitionPage", () => {
  it("shows month totals and each student's breakdown", async () => {
    mockApi();
    renderPage();
    const row = await screen.findByRole("row", { name: "An" });
    expect(within(row).getAllByText("630.000đ").length).toBe(3); // học phí, nợ cũ, tổng (this month only)
    expect(within(row).queryByText("1.260.000đ")).toBeNull();
    expect(within(row).getByText("Tháng 11/2026: 630.000đ")).toBeTruthy();
    expect(screen.getByText("1.470.000đ")).toBeTruthy(); // month total without old debt
    expect(screen.getByText("1/2 học sinh")).toBeTruthy();
  });

  it("Đã nộp for a student with old debt asks: this month only, or with the debt", async () => {
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    const row = await screen.findByRole("row", { name: "An" });
    await u.click(within(row).getByRole("button", { name: "Đã nộp" }));
    await u.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Chỉ tháng này (630.000đ)" }));
    await vi.waitFor(() => expect(sent(calls, "/api/tuition/status")).toEqual([{ studentId: "s1", monthKey: "2026-12", action: "paid", monthKeys: ["2026-12"] }]));
    await u.click(within(screen.getByRole("row", { name: "An" })).getByRole("button", { name: "Đã nộp" }));
    await u.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cả nợ cũ (1.260.000đ)" }));
    await vi.waitFor(() => expect(sent(calls, "/api/tuition/status")[1]).toEqual({ studentId: "s1", monthKey: "2026-12", action: "paid" }));
  });

  it("Bỏ nộp needs a second click", async () => {
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    const row = await screen.findByRole("row", { name: "Bình" });
    await u.click(within(row).getByRole("button", { name: "Bỏ nộp" }));
    expect(sent(calls, "/api/tuition/status")).toEqual([]);
    await u.click(within(row).getByRole("button", { name: "Xác nhận bỏ nộp" }));
    await vi.waitFor(() => expect(sent(calls, "/api/tuition/status")[0]).toMatchObject({ studentId: "s2", action: "unpaid" }));
  });

  it("message dialog shows the parent text and marks sent", async () => {
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.click(within(await screen.findByRole("row", { name: "An" })).getByRole("button", { name: "Tin nhắn" }));
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByText(/Kính gửi phụ huynh bé An/)).toBeTruthy();
    await u.click(within(dlg).getByRole("button", { name: "Đánh dấu đã gửi" }));
    await vi.waitFor(() => expect(sent(calls, "/api/tuition/status")).toEqual([{ studentId: "s1", monthKey: "2026-12", action: "sent" }]));
  });

  it("bulk send covers unsent students with something to pay, without client snapshots", async () => {
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Đánh dấu đã gửi (2)" }));
    await u.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Đánh dấu 2 học sinh" }));
    await vi.waitFor(() => expect(sent(calls, "/api/tuition/status/bulk")).toEqual([{ monthKey: "2026-12", action: "sent", items: [{ studentId: "s1" }, { studentId: "s2" }] }]));
  });

  it("material fee and adjustment dialogs", async () => {
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.click(within(await screen.findByRole("row", { name: "An" })).getByRole("button", { name: "0đ" }));
    let dlg = screen.getByRole("dialog");
    await u.clear(within(dlg).getByLabelText("Số tiền (đ)"));
    await u.type(within(dlg).getByLabelText("Số tiền (đ)"), "120.000");
    await u.type(within(dlg).getByLabelText("Ghi chú"), "Sách");
    await u.click(within(dlg).getByRole("button", { name: "Lưu học liệu" }));
    await vi.waitFor(() => expect(sent(calls, "/api/tuition/status")).toEqual([{ studentId: "s1", monthKey: "2026-12", action: "material", materialFee: 120000, materialNote: "Sách" }]));

    // s2's invoice is paid, so its adjustment is locked
    await u.click(within(screen.getByRole("row", { name: "Bình" })).getByRole("button", { name: "210.000đ" }));
    dlg = screen.getByRole("dialog");
    expect(within(dlg).getByText(/đã gửi hoặc đã nộp/)).toBeTruthy();
    expect(within(dlg).queryByRole("button", { name: "Lưu thay đổi" })).toBeNull();
  });

  it("month navigation loads the previous month", async () => {
    const calls = mockApi();
    renderPage();
    await screen.findByRole("row", { name: "An" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Tháng trước" }));
    await vi.waitFor(() => expect(calls.some((c) => c.url === "/api/tuition/state?month=2026-11")).toBe(true));
  });

  it("Đã nộp tất cả marks the unpaid students, then the button becomes Hủy nộp tất cả", async () => {
    paidAll = false;
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "Đã nộp tất cả (1)" }));
    let dlg = screen.getByRole("dialog");
    expect(within(dlg).getByText("630.000đ")).toBeTruthy();
    await u.click(within(dlg).getByRole("checkbox", { name: /Tính cả nợ cũ/ }));
    expect(within(dlg).getByText("1.260.000đ")).toBeTruthy();
    await u.click(within(dlg).getByRole("button", { name: "Xác nhận đã nộp 1 học sinh" }));
    await vi.waitFor(() => expect(sent(calls, "/api/tuition/status/bulk")).toEqual([{ monthKey: "2026-12", action: "paid", items: [{ studentId: "s1" }], includeArrears: true }]));
    await u.click(await screen.findByRole("button", { name: "Hủy nộp tất cả" }));
    dlg = screen.getByRole("dialog");
    await u.click(within(dlg).getByRole("button", { name: "Xác nhận hủy nộp 2 học sinh" }));
    await vi.waitFor(() => expect(sent(calls, "/api/tuition/status/bulk")[1]).toEqual({ monthKey: "2026-12", action: "unpaid", items: [{ studentId: "s1" }, { studentId: "s2" }] }));
    expect(await screen.findByRole("button", { name: "Đã nộp tất cả (1)" })).toBeTruthy(); // mock keeps s2 paid
  });

  it("the bulk buttons follow the filtered list", async () => {
    paidAll = false;
    mockApi();
    renderPage();
    const u = userEvent.setup();
    await screen.findByRole("button", { name: "Đã nộp tất cả (1)" });
    await u.type(screen.getByLabelText("Tìm học sinh"), "Bình");
    expect(screen.getByRole("button", { name: "Hủy nộp tất cả" })).toBeTruthy(); // Bình alone is already paid
  });
});

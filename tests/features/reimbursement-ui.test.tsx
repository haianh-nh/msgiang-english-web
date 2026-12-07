import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { ReimbursementPanel, ReimbursementsButton } from "@/features/payroll/PayrollExtras";

const wrap = (el: React.ReactNode) => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{el}</SWRConfig>);
const item = { id: "r1", teacherId: "t1", name: "Cô Lan", amount: 230000, purpose: "Giấy in", purchaseDate: "2026-12-05", status: "pending", rejectReason: "", payrollMonth: "", receiptUrl: "https://x/r.jpg", createdAt: "" };

describe("ReimbursementPanel", () => {
  it("staff upload the receipt then submit", async () => {
    const calls: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method || "GET", body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
      if (url === "/api/reimbursements" && !init?.method) return new Response(JSON.stringify({ items: [] }));
      if (url === "/api/reimbursements/upload-url") return new Response(JSON.stringify({ path: "receipts/t1/1.jpg", uploadUrl: "https://storage/up" }));
      return new Response(JSON.stringify({ ok: true }));
    }));
    const onChanged = vi.fn();
    wrap(<ReimbursementPanel admin={false} month="2026-12" onChanged={onChanged} />);
    await userEvent.click(await screen.findByRole("button", { name: "+ Gửi yêu cầu ứng tiền" }));
    await userEvent.type(screen.getByLabelText("Số tiền (đ)"), "230000");
    await userEvent.type(screen.getByLabelText("Mục đích"), "Giấy in");
    await userEvent.click(screen.getByRole("button", { name: "Gửi" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    await userEvent.upload(screen.getByLabelText("Ảnh hóa đơn"), new File(["x"], "hd.jpg", { type: "image/jpeg" }));
    await userEvent.click(screen.getByRole("button", { name: "Gửi" }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(calls.find((c) => c.url === "https://storage/up")?.method).toBe("PUT");
    expect(calls.find((c) => c.url === "/api/reimbursements" && c.method === "POST")!.body).toMatchObject({ amount: 230000, purpose: "Giấy in", receiptPath: "receipts/t1/1.jpg" });
  });

  it("Admin sees the waiting count, opens the list and approves", async () => {
    const calls: any[] = [];
    const done = { ...item, id: "r2", status: "rejected", rejectReason: "Thiếu hóa đơn" };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method || "GET" });
      if (url === "/api/reimbursements?view=count") return new Response(JSON.stringify({ pending: 1 }));
      if (url === "/api/reimbursements?status=all") return new Response(JSON.stringify({ items: [item, done] }));
      return new Response(JSON.stringify({ ok: true, payrollMonth: "2026-11" }));
    }));
    const onChanged = vi.fn();
    wrap(<ReimbursementsButton onChanged={onChanged} />);
    await userEvent.click(await screen.findByRole("button", { name: "Yêu cầu ứng tiền, 1 chờ duyệt" }));
    expect(await screen.findByRole("button", { name: "Chờ duyệt (1)" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Từ chối (1)" }));
    expect(screen.getByText((t) => t.includes("Lý do từ chối: Thiếu hóa đơn"))).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Chờ duyệt (1)" }));
    await userEvent.click(screen.getByRole("button", { name: "Duyệt" }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalledWith("Đã duyệt 230.000đ cho Cô Lan, cộng vào lương tháng 11/2026."));
    expect(calls.some((c) => c.url === "/api/reimbursements/r1" && c.method === "PATCH")).toBe(true);
  });
});

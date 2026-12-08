import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { ReimbursementPanel, ReimbursementsButton } from "@/features/payroll/PayrollExtras";

const wrap = (el: React.ReactNode) => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>{el}</SWRConfig>);
const item = { id: "r1", teacherId: "t1", name: "Cô Lan", amount: 230000, purpose: "Giấy in", purchaseDate: "2026-12-05", status: "pending", rejectReason: "", payrollMonth: "", receiptUrl: "https://x/r.jpg", createdAt: "" };

describe("ReimbursementPanel", () => {
  it("staff may send without a photo, or with one (uploaded first)", async () => {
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
    (URL as any).createObjectURL = vi.fn(() => "blob:x"); (URL as any).revokeObjectURL = vi.fn();
    await userEvent.upload(screen.getByLabelText("Chọn ảnh từ máy"), new File(["x"], "hd.jpg", { type: "image/jpeg" }));
    await userEvent.click(screen.getByRole("button", { name: "Gửi yêu cầu" }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(calls.find((c) => c.url === "https://storage/up")?.method).toBe("PUT");
    expect(calls.find((c) => c.url === "/api/reimbursements" && c.method === "POST")!.body).toMatchObject({ amount: 230000, purpose: "Giấy in", receiptPath: "receipts/t1/1.jpg" });
  });

  it("lists the requests of the month being viewed", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { urls.push(url); return new Response(JSON.stringify({ items: [{ ...item, month: "2026-11" }] })); }));
    wrap(<ReimbursementPanel month="2026-11" onChanged={() => {}} />);
    expect(await screen.findByText("Các khoản tính vào lương tháng 11/2026")).toBeTruthy();
    expect(await screen.findByText((t) => t.includes("duyệt xong sẽ vào lương tháng 11/2026"))).toBeTruthy();
    expect(urls).toContain("/api/reimbursements?month=2026-11");
  });

  it("without a photo nothing is uploaded", async () => {
    const calls: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method || "GET", body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body });
      if (url === "/api/reimbursements" && !init?.method) return new Response(JSON.stringify({ items: [] }));
      return new Response(JSON.stringify({ ok: true }));
    }));
    const onChanged = vi.fn();
    wrap(<ReimbursementPanel onChanged={onChanged} />);
    await userEvent.click(await screen.findByRole("button", { name: "+ Gửi yêu cầu ứng tiền" }));
    await userEvent.type(screen.getByLabelText("Số tiền (đ)"), "50000");
    await userEvent.type(screen.getByLabelText("Mục đích"), "Nước");
    await userEvent.click(screen.getByRole("button", { name: "Gửi yêu cầu" }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(calls.some((c) => c.url === "/api/reimbursements/upload-url")).toBe(false);
    expect(calls.find((c) => c.method === "POST")!.body).toMatchObject({ amount: 50000, receiptPath: "" });
  });

  it("staff delete a request after confirming, approved ones too; one in a closed month has no delete", async () => {
    const calls: any[] = [];
    const items = [item, { ...item, id: "r2", purpose: "Bút", status: "rejected" }, { ...item, id: "r3", purpose: "Kéo", status: "approved", payrollMonth: "2026-11" }, { ...item, id: "r4", purpose: "Băng dính", status: "approved", payrollMonth: "2026-10", locked: true }];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method || "GET" });
      if (url === "/api/reimbursements" && (init?.method || "GET") === "GET") return new Response(JSON.stringify({ items }));
      return new Response(JSON.stringify({ ok: true }));
    }));
    const onChanged = vi.fn();
    wrap(<ReimbursementPanel onChanged={onChanged} />);
    expect(await screen.findByRole("button", { name: "Xóa yêu cầu Giấy in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Xóa yêu cầu Bút" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Xóa yêu cầu Băng dính" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Xóa yêu cầu Kéo" }));
    expect(screen.getByText("Khoản này đã được duyệt. Xóa đi thì lương tháng 11/2026 sẽ bớt 230.000đ.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Không xóa" }));
    await userEvent.click(screen.getByRole("button", { name: "Xóa yêu cầu Giấy in" }));
    await userEvent.click(screen.getByRole("button", { name: "Không xóa" }));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Xóa yêu cầu Giấy in" }));
    await userEvent.click(screen.getByRole("button", { name: "Xóa yêu cầu" }));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalledWith("Đã xóa yêu cầu ứng tiền."));
    expect(calls.find((c) => c.method === "DELETE")!.url).toBe("/api/reimbursements/r1");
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

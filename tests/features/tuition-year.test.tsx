import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import { TuitionYearPage } from "@/features/tuition/TuitionYearPage";

const line = (m: string, o: any = {}) => ({ monthKey: m, students: 0, charges: 0, tuition: 0, adjustments: 0, materials: 0, credits: 0, collected: 0, outstanding: 0, paidStudents: 0, sentStudents: 0, tracked: false, ...o });
function mockApi() {
  const calls: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(url);
    const year = new URL(url, "http://x").searchParams.get("year")!;
    const months = Array.from({ length: 12 }, (_, i) => line(`${year}-${String(i + 1).padStart(2, "0")}`));
    months[10] = line(`${year}-11`, { students: 2, charges: 1300000, tuition: 1260000, materials: 120000, credits: 80000, collected: 630000, outstanding: 670000, paidStudents: 1, tracked: true });
    months[11] = line(`${year}-12`, { students: 2, charges: 1260000, tuition: 1260000, outstanding: 1260000 });
    return new Response(JSON.stringify({ year, currentMonth: "2026-12", months }));
  }));
  return calls;
}

describe("TuitionYearPage", () => {
  it("shows twelve months with year totals and links to each month", async () => {
    mockApi();
    render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><TuitionYearPage today="2026-12-06" /></SWRConfig>);
    const nov = await screen.findByRole("row", { name: "Tháng 11/2026" });
    expect(within(nov).getByText("630.000đ")).toBeTruthy();
    expect(within(nov).getByText("1/2")).toBeTruthy();
    expect(within(nov).getByRole("link").getAttribute("href")).toBe("/hoc-phi?month=2026-11");
    const total = screen.getByRole("row", { name: "Cả năm" });
    expect(within(total).getByText("2.560.000đ")).toBeTruthy(); // phải thu
    expect(within(total).getByText("670.000đ")).toBeTruthy(); // chưa thu: only November is tracked (December nobody paid yet)
    expect(within(screen.getByRole("row", { name: "Tháng 12/2026" })).getByText("chưa theo dõi")).toBeTruthy();
    expect(within(total).getByText("25%")).toBeTruthy();
    expect(screen.getAllByRole("row").length).toBe(14); // header + 12 + total
  });

  it("year navigation", async () => {
    const calls = mockApi();
    render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><TuitionYearPage today="2026-12-06" /></SWRConfig>);
    await screen.findByRole("row", { name: "Tháng 11/2026" });
    await userEvent.setup().click(screen.getByRole("button", { name: "Năm trước" }));
    expect(await screen.findByRole("row", { name: "Tháng 11/2025" })).toBeTruthy();
    expect(calls).toContain("/api/tuition/year?year=2025");
  });
});

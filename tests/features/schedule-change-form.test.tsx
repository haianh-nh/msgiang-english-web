import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ClassFormDialog } from "@/features/classes/ClassFormDialog";

const source = { id: "k1", name: "G3.1", teacherId: "", taId: "", time: "17h00 - 18h30 Mon; Wed", startDate: "2026-06-01", status: "active", students: [] };

describe("changing the schedule of a running class", () => {
  it("asks from which date and sends it; untouched schedules send no date", async () => {
    const bodies: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { bodies.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify({ ok: true })); }));
    const { unmount } = render(<ClassFormDialog mode="edit" source={source as any} teachers={[]} today="2026-12-07" onClose={() => {}} onDone={() => {}} />);
    expect(screen.queryByLabelText("Áp dụng lịch mới từ ngày")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(bodies[0].scheduleEffectiveFrom).toBeUndefined();
    unmount();

    render(<ClassFormDialog mode="edit" source={source as any} teachers={[]} today="2026-12-07" onClose={() => {}} onDone={() => {}} />);
    await userEvent.selectOptions(screen.getByLabelText("Buổi 1 · Ngày học"), "Tue");
    const date = screen.getByLabelText("Áp dụng lịch mới từ ngày") as HTMLInputElement;
    expect(date.value).toBe("2026-12-07");
    expect(screen.getByText(/Trước ngày 07\/12\/2026 lớp giữ lịch cũ/)).toBeTruthy();
    await userEvent.clear(date);
    await userEvent.type(date, "2026-12-14");
    await userEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(bodies[1]).toMatchObject({ scheduleEffectiveFrom: "2026-12-14", schedules: [{ day: "Tue" }, { day: "Wed" }] });
  });

  it("shows a change that is already planned", () => {
    const planned = { ...source, scheduleVersions: [{ from: "", time: "17h00 - 18h30 Mon; Wed" }, { from: "2026-12-14", time: "18h00 - 19h30 Tue; Thu" }] };
    render(<ClassFormDialog mode="edit" source={planned as any} teachers={[]} today="2026-12-07" onClose={() => {}} onDone={() => {}} />);
    expect(screen.getByText(/đã hẹn đổi sang lịch này từ ngày 14\/12\/2026/)).toBeTruthy();
    expect((screen.getByLabelText("Buổi 1 · Ngày học") as HTMLSelectElement).value).toBe("Tue");
  });
});

describe("1-1 class flag", () => {
  it("shows the current flag and sends the change", async () => {
    const bodies: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { bodies.push(JSON.parse(String(init?.body))); return new Response(JSON.stringify({ ok: true })); }));
    render(<ClassFormDialog mode="edit" source={{ ...source, oneOnOne: true } as any} teachers={[]} today="2026-12-07" onClose={() => {}} onDone={() => {}} />);
    const box = screen.getByLabelText("Lớp 1-1 (một học sinh, tính lương mức dạy 1-1)") as HTMLInputElement;
    expect(box.checked).toBe(true);
    await userEvent.click(box);
    await userEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(bodies[0]).toMatchObject({ oneOnOne: false });
  });
});

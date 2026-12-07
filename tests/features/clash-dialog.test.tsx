import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ClassFormDialog } from "@/features/classes/ClassFormDialog";

describe("teacher clash on class form", () => {
  it("lists the clash, then saves with confirmation when the user insists", async () => {
    const bodies: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      const b = JSON.parse(String(init?.body));
      bodies.push(b);
      if (!b.confirmTeacherConflicts) {
        return new Response(JSON.stringify({ error: "Giáo viên bị trùng giờ với lớp khác.", code: "teacher_conflict", conflicts: ["Cô Lan đang dạy G3.2 · Thứ 2 17:00–18:30"] }), { status: 409 });
      }
      return new Response(JSON.stringify({ ok: true, class: { id: "new" } }));
    }));
    const onDone = vi.fn();
    render(<ClassFormDialog mode="create" teachers={[{ id: "t1", name: "Cô Lan" } as any]} today="2026-12-07" onClose={() => {}} onDone={onDone} />);
    await userEvent.type(screen.getByPlaceholderText("VD: G3.1"), "G3.9");
    await userEvent.selectOptions(screen.getAllByRole("combobox")[0], "t1");
    await userEvent.click(screen.getByRole("button", { name: "Tạo lớp" }));
    expect(await screen.findByText("Cô Lan đang dạy G3.2 · Thứ 2 17:00–18:30")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Vẫn lưu dù trùng giờ" }));
    expect(onDone).toHaveBeenCalledWith("Đã tạo lớp G3.9.", "new");
    expect(bodies.map((b) => b.confirmTeacherConflicts)).toEqual([false, true]);
  });

  it("student clashes cannot be confirmed", async () => {
    const { ClashNotice } = await import("@/components/ui/ClashNotice");
    render(<ClashNotice clash={{ kind: "student", lines: ["An đang học G3.1 · 08/12 17:30–19:00"] }} />);
    expect(screen.getByText(/chọn buổi khác/)).toBeTruthy();
  });
});

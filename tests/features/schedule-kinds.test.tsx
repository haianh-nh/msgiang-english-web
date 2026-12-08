import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { SessionUser } from "@/lib/client/roles";

let currentUser: SessionUser = { id: "u", name: "A", phone: "", email: "", roles: ["admin"], status: "active", mustChangePassword: false };
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout: vi.fn() }) }));
import { isOneOnOne, SchedulePage } from "@/features/schedule/SchedulePage";

describe("isOneOnOne", () => {
  it("recognises 1-1 class names only", () => {
    for (const n of ["Minh Quang Jack 1-1", "Phương Nga 1-1", "Kèm 1 kèm 1", "Diệu Anh 1 - 1"]) expect(isOneOnOne(n)).toBe(true);
    for (const n of ["G1.1", "G2.1", "Học kèm G1.2 (7/12)", "G11-12"]) expect(isOneOnOne(n)).toBe(false);
  });
});

describe("schedule card labels", () => {
  it("shows kind labels, substitute teacher and incoming makeup students", async () => {
    const classes = {
      teachers: [{ id: "t1", name: "Cô Lan" }, { id: "t2", name: "Ms Dung" }],
      classes: [
        { id: "c1", name: "G3.1", oneOnOne: false, teacherId: "t1", teacher: "Cô Lan", time: "17h00 - 18h30 Mon", status: "active", startDate: "2026-06-01", students: [{ id: "s1", name: "An" }] },
        { id: "c2", name: "Jack", oneOnOne: true, teacherId: "t1", teacher: "Cô Lan", taId: "t3", ta: "Ms Ánh", time: "09h00 - 10h30 Tue", status: "active", startDate: "2026-06-01", students: [{ id: "s2", name: "Jack" }] },
        { id: "c3", name: "Học kèm GK", teacherId: "t1", teacher: "Cô Lan", time: "", status: "active", startDate: "2026-12-09", note: "__tutoring_session__", students: [] },
      ],
    };
    const schedule = {
      classCancellations: { "c1|2026-12-07|Mon|17:00-18:30": { classId: "c1", reason: "Nghỉ lễ" } },
      classMakeupSessions: [
        { classId: "c1", date: "2026-12-10", start: "18:00", end: "19:30", teacherId: "t2", teacher: "Ms Dung", sessionKind: "class_makeup" },
        { classId: "c3", date: "2026-12-09", start: "17:00", end: "17:30", teacherId: "t1", teacher: "Cô Lan", sessionKind: "tutoring", className: "Học kèm GK" },
      ],
      makeupPlans: [{ id: "p1", studentId: "s9", targetSessionKey: "c2|2026-12-08|Tue|09:00-10:30", status: "scheduled" }],
      makeupStudents: { s9: { id: "s9", name: "Bình" } },
      attendanceSessions: {},
    };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(url.startsWith("/api/classes") ? classes : schedule))));
    render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}><SchedulePage today="2026-12-07" nowMs={Date.parse("2026-12-07T08:00:00+07:00")} /></SWRConfig>);

    const sub = await screen.findByRole("button", { name: /G3\.1 18:00–19:30/ });
    expect(within(sub).queryByText("1-1")).toBeNull();
    expect(within(sub).getByText("Dạy bù")).toBeTruthy();
    expect(within(sub).getByText("GV Ms Dung (dạy thay)")).toBeTruthy();
    expect(within(sub).getByText("Chưa dạy")).toBeTruthy();
    // The class's "Lớp 1-1" flag decides, not its name.
    const one = screen.getByRole("button", { name: /Jack/ });
    expect(within(one).getByText("1-1")).toBeTruthy();
    expect(within(one).getByText("+1 học bù")).toBeTruthy();
    // Teacher and TA on the card, and in the popup.
    expect(within(one).getByText("GV Cô Lan")).toBeTruthy();
    expect(within(one).getByText("TA Ms Ánh")).toBeTruthy();
    await userEvent.click(one);
    const dlg = screen.getByRole("dialog");
    expect(within(dlg).getByText("Giáo viên").nextSibling?.textContent).toBe("Cô Lan");
    expect(within(dlg).getByText("Trợ giảng (TA)").nextSibling?.textContent).toBe("Ms Ánh");
    await userEvent.click(within(dlg).getByRole("button", { name: "Đóng" }));
    const tut = screen.getByRole("button", { name: /Học kèm GK/ });
    expect(within(tut).getAllByText("Học kèm").length).toBeGreaterThan(0);
    expect(tut.getAttribute("data-kind")).toBe("tutoring");
    expect(screen.getByLabelText("Chú thích")).toBeTruthy();
  });
});

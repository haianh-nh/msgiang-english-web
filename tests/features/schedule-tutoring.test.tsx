import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import type { Role, SessionUser } from "@/lib/client/roles";

let currentUser: SessionUser;
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout: vi.fn() }) }));
import { SchedulePage } from "@/features/schedule/SchedulePage";

const as = (...roles: Role[]) => { currentUser = { id: "u", name: "U", phone: "09", email: "", roles, status: "active", mustChangePassword: false }; };
const classes = { teachers: [{ id: "t1", name: "Cô Lan", status: "active" }], classes: [{ id: "c1", name: "G3.1", teacherId: "t1", teacher: "Cô Lan", time: "17h30 - 19h00 Mon", status: "active", startDate: "2026-06-01", students: [{ id: "s1", name: "An" }] }] };
const makeup = { students: { s1: { id: "s1", name: "An", classId: "c1" } }, supportClasses: [{ id: "c1", name: "G3.1" }], absenceRecords: [{ id: "a1", studentId: "s1", sourceClassId: "c1", sourceSessionKey: "c1|2026-11-30|Mon|17:30-19:00", status: "pending" }], makeupPlans: [], attendanceSessions: {} };

function serve() {
  const posts: any[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const json = (b: unknown) => new Response(JSON.stringify(b));
    if (init?.method === "POST") { posts.push({ url, body: JSON.parse(String(init.body)) }); return json({ ok: true }); }
    if (url.startsWith("/api/classes")) return json(classes);
    if (url.startsWith("/api/makeup/state")) return json(makeup);
    if (url.startsWith("/api/schedule/state")) return json({ classCancellations: {}, classMakeupSessions: [], makeupPlans: [], attendanceSessions: {} });
    return json({});
  }));
  return posts;
}
const page = () => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><SchedulePage today="2026-12-07" nowMs={Date.parse("2026-12-07T09:00:00+07:00")} /></SWRConfig>);

describe("Thêm lớp học kèm on Lịch dạy", () => {
  it("opens the same dialog as Học bù and creates the tutoring class", async () => {
    as("manager", "teacher");
    const posts = serve();
    page();
    await userEvent.click(await screen.findByRole("button", { name: "+ Thêm lớp học kèm" }));
    expect(await screen.findByRole("heading", { name: "Thêm lớp học kèm" })).toBeTruthy();
    await userEvent.type(screen.getByPlaceholderText(/Học kèm G3.3/), "Kèm thứ 7");
    await userEvent.selectOptions(screen.getAllByRole("combobox")[0], "t1");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Tạo lớp học kèm" }));
    expect(await screen.findByText(/Đã tạo lớp học kèm Kèm thứ 7 với 1 học sinh/)).toBeTruthy();
    expect(posts[0]).toMatchObject({ url: "/api/schedule/tutoring", body: { name: "Kèm thứ 7", teacherId: "t1", absenceIds: ["a1"] } });
  });
  it("teachers do not get the button", async () => {
    as("teacher");
    serve();
    page();
    await screen.findByText(/Lượt vắng/);
    expect(screen.queryByRole("button", { name: "+ Thêm lớp học kèm" })).toBeNull();
  });
});

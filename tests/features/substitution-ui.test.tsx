import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { buildWeekSessions } from "@/features/schedule/week";
import { SubstituteDialog } from "@/features/schedule/SubstituteDialog";

const KEY = "c1|2026-12-08|Tue|17:00-18:30";
const classes = [
  { id: "c1", name: "G3.1", teacherId: "t1", teacher: "Cô Lan", taId: "t2", ta: "Thầy Nam", time: "17h00 - 18h30 Tue", status: "active", startDate: "2026-06-01", students: [] },
  { id: "c2", name: "G5.2", teacherId: "t3", teacher: "Ms Dung", time: "17h00 - 18h30 Thu", status: "active", startDate: "2026-06-01", students: [] },
];
const teachers = [{ id: "t1", userId: "u1", name: "Cô Lan" }, { id: "t2", userId: "u2", name: "Thầy Nam" }, { id: "t3", userId: "u3", name: "Ms Dung" }];
const schedule = { substitutions: { [KEY]: { teacher: { id: "t3", name: "Ms Dung" } } } };
const as = (id: string, roles: string[]) => ({ id, name: id, phone: "", email: "", roles, status: "active", mustChangePassword: false }) as any;

describe("substitutions in the week", () => {
  it("the lesson shows the substitute and keeps the original name", () => {
    const w = buildWeekSessions({ classes, teachers, schedule, user: as("admin", ["admin"]), weekStart: "2026-12-07" });
    const s = w.find((x) => x.key === KEY)!;
    expect(s).toMatchObject({ teacher: "Ms Dung", teacherId: "t3", covered: { teacher: "Cô Lan" }, ta: "Thầy Nam" });
  });
  it("the substitute sees the covered lesson in another teacher's class; the absent teacher still sees it", () => {
    const sub = buildWeekSessions({ classes, teachers, schedule, user: as("u3", ["teacher"]), weekStart: "2026-12-07" });
    expect(sub.map((x) => x.className).sort()).toEqual(["G3.1", "G5.2"]);
    const orig = buildWeekSessions({ classes, teachers, schedule, user: as("u1", ["teacher"]), weekStart: "2026-12-07" });
    expect(orig.map((x) => x.className)).toEqual(["G3.1"]);
    const ta = buildWeekSessions({ classes, teachers, schedule, user: as("u2", ["ta"]), weekStart: "2026-12-07" });
    expect(ta.map((x) => x.className)).toEqual(["G3.1"]);
  });
});

describe("SubstituteDialog", () => {
  const session = { key: KEY, classId: "c1", className: "G3.1", teacher: "Cô Lan", teacherId: "t1", ta: "Thầy Nam", taId: "t2", date: "2026-12-08", day: "Tue", start: "17:00", end: "18:30", kind: "regular", cancelled: false, studentCount: 0 } as any;
  const staff = [{ id: "t1", name: "Cô Lan" }, { id: "t2", name: "Thầy Nam" }, { id: "t3", name: "Ms Dung" }, { id: "t4", name: "Lễ tân Hoa" }];

  it("posts the role and the person; the class's own people are not offered", async () => {
    const posts: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { posts.push(JSON.parse(String(init?.body))); return new Response("{}"); }));
    const onDone = vi.fn();
    render(<SubstituteDialog session={session} staff={staff} onClose={() => {}} onDone={onDone} />);
    const person = screen.getByLabelText("Người dạy thay");
    expect(Array.from((person as HTMLSelectElement).options).map((o) => o.text)).toEqual(["Chọn nhân viên…", "Lễ tân Hoa", "Ms Dung"]);
    await userEvent.selectOptions(screen.getByLabelText("Dạy thay cho"), "ta");
    await userEvent.selectOptions(screen.getByLabelText("Người dạy thay"), "t4");
    await userEvent.click(screen.getByRole("button", { name: "Lưu dạy thay" }));
    expect(posts[0]).toEqual({ sessionKey: KEY, role: "ta", substituteTeacherId: "t4", confirmTeacherConflicts: false });
    expect(onDone).toHaveBeenCalled();
  });

  it("can remove an existing substitution", async () => {
    const bodies: any[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => { bodies.push({ method: init?.method, body: JSON.parse(String(init?.body)) }); return new Response("{}"); }));
    render(<SubstituteDialog session={{ ...session, teacher: "Ms Dung", teacherId: "t3", covered: { teacher: "Cô Lan" } }} staff={staff} onClose={() => {}} onDone={() => {}} />);
    expect(screen.getByText(/Đang có người dạy thay: Ms Dung \(thay Cô Lan\)/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Bỏ dạy thay" }));
    expect(bodies[0]).toEqual({ method: "DELETE", body: { sessionKey: KEY, role: "teacher" } });
  });
});

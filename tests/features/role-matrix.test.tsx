// Every page of the menu, opened by every role, against a fake server that answers 403 exactly where
// the real API routes do. A page must not call an endpoint its role cannot use, and must not show an error.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { SWRConfig } from "swr";
import type { ReactElement } from "react";
import { navFor, type Role, type RouteKey, type SessionUser } from "@/lib/client/roles";

let currentUser: SessionUser;
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: any) => <a href={href} {...rest}>{children}</a> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => "/" }));

import { OverviewPage } from "@/features/overview/OverviewPage";
import { ClassesPage } from "@/features/classes/ClassesPage";
import { SchedulePage } from "@/features/schedule/SchedulePage";
import { LibraryPage } from "@/features/library/LibraryPage";
import { EvaluationPage } from "@/features/evaluation/EvaluationPage";
import { TeachersPage } from "@/features/teachers/TeachersPage";
import { MakeupPage } from "@/features/makeup/MakeupPage";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { PayrollPage } from "@/features/payroll/PayrollPage";

type Who = "admin" | "manager" | "receptionist" | "teacher" | "ta";
const ROLES: Record<Who, Role[]> = { admin: ["admin"], manager: ["teacher", "manager"], receptionist: ["receptionist"], teacher: ["teacher"], ta: ["ta"] };
const has = (w: Who, r: Role) => ROLES[w].includes(r);
const manage = (w: Who) => has(w, "admin") || has(w, "manager") || has(w, "receptionist");
const tuition = (w: Who) => has(w, "admin") || has(w, "manager");

/** Same rules as the GET handlers in app/api. */
function allowed(w: Who, path: string) {
  if (path.startsWith("/api/tuition/")) return tuition(w);
  if (path.startsWith("/api/teachers")) return manage(w);
  if (path.startsWith("/api/payroll/staff") || path.startsWith("/api/payroll/qr-upload")) return has(w, "admin");
  if (path.startsWith("/api/backup/") || path.startsWith("/api/health")) return has(w, "admin");
  return true;
}

const TODAY = "2026-12-07"; // Monday
const NOW = Date.parse("2026-12-07T09:00:00+07:00");
const teachers = [
  { id: "t1", userId: "u-teacher", phone: "01", name: "Cô Lan", roles: ["teacher"], status: "active" },
  { id: "t2", userId: "u-ta", phone: "02", name: "Thầy Nam", roles: ["ta"], status: "active" },
  { id: "t3", userId: "u-manager", phone: "03", name: "Cô Giang", roles: ["teacher", "manager"], status: "active" },
];
const classes = [
  { id: "k1", name: "G3.1", teacherId: "t1", teacher: "Cô Lan", taId: "t2", ta: "Thầy Nam", time: "17h30 - 19h00 Mon; Thu", status: "active", startDate: "2026-06-01", students: [{ id: "s1", name: "An" }] },
  { id: "k2", name: "G5.2", teacherId: "t3", teacher: "Cô Giang", time: "18h00 - 19h30 Tue; Fri", status: "active", startDate: "2026-06-01", students: [{ id: "s2", name: "Bình" }] },
];
const body = (path: string): unknown => {
  if (path === "/api/classes") return { classes, teachers };
  if (path === "/api/schedule/state") return { classCancellations: {}, classMakeupSessions: [], makeupPlans: [], makeupStudents: {}, attendanceSessions: {} };
  if (path === "/api/makeup/state") return { students: {}, supportClasses: [], absenceRecords: [], makeupPlans: [], attendanceSessions: {} };
  if (path === "/api/makeup/months") return { months: ["2026-12"] };
  if (path === "/api/evaluations") return { items: [] };
  if (path === "/api/library") return { items: [{ id: "f1", type: "pdf", extension: "pdf", title: "Unit 1", fileName: "u1.pdf" }] };
  if (path === "/api/teachers") return { teachers };
  if (path === "/api/settings") return { settings: { center_name: "Ms.Giang", session_capacity: 15, tuition_per_session: 70000 } };
  if (path === "/api/payroll") return { month: "2026-12", rows: [], noCard: [] };
  if (path === "/api/reimbursements") return { items: [] };
  if (path === "/api/tuition/state") return { monthKey: "2026-12", billingRows: [], payments: {} };
  return { ok: true };
};

let denied: string[] = [];
function serve(w: Who) {
  denied = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const path = new URL(url, "http://x").pathname;
    if (!allowed(w, path)) { denied.push(path); return new Response(JSON.stringify({ error: "Không có quyền" }), { status: 403 }); }
    return new Response(JSON.stringify(body(path)));
  }));
}

const PAGES: Partial<Record<RouteKey, () => ReactElement>> = {
  overview: () => <OverviewPage today={TODAY} />,
  classes: () => <ClassesPage today={TODAY} />,
  schedule: () => <SchedulePage today={TODAY} nowMs={NOW} />,
  homework: () => <LibraryPage />,
  evaluation: () => <EvaluationPage today={TODAY} />,
  teachers: () => <TeachersPage />,
  makeup: () => <MakeupPage today={TODAY} nowMs={NOW} />,
  settings: () => <SettingsPage />,
  payroll: () => <PayrollPage initialMonth="2026-12" />,
};

const as = (w: Who) => { currentUser = { id: `u-${w}`, name: w, phone: "09", email: "", roles: ROLES[w], status: "active", mustChangePassword: false }; };
const open = (key: RouteKey) => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>{PAGES[key]!()}</SWRConfig>);
const settle = () => waitFor(() => expect(screen.queryAllByLabelText("Đang tải")).toHaveLength(0), { timeout: 3000 });

afterEach(() => cleanup());

describe("every role × every page in its menu", () => {
  for (const w of Object.keys(ROLES) as Who[]) {
    as(w);
    const keys = navFor(currentUser).filter((k) => k !== "tuition");
    for (const key of keys) {
      it(`${w} → ${key}: no forbidden call, no error`, async () => {
        as(w); serve(w); open(key);
        await settle();
        expect(denied).toEqual([]);
        expect(screen.queryAllByRole("alert").map((a) => a.textContent)).toEqual([]);
      });
    }
  }
});

describe("what each role sees", () => {
  it("teacher: only own class on the schedule, no management buttons", async () => {
    as("teacher"); serve("teacher"); open("schedule"); await settle();
    expect(screen.getAllByText(/G3\.1/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/G5\.2/)).toBeNull();
    cleanup(); serve("teacher"); open("makeup"); await settle();
    expect(screen.queryByRole("button", { name: "Xóa dữ liệu tháng" })).toBeNull();
    cleanup(); serve("teacher"); open("homework"); await settle();
    expect(screen.queryByRole("button", { name: /Xóa/ })).toBeNull();
  });
  it("TA: sees the class where they assist", async () => {
    as("ta"); serve("ta"); open("schedule"); await settle();
    expect(screen.getAllByText(/G3\.1/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/G5\.2/)).toBeNull();
  });
  it("manager: every class, plus tuition on the overview", async () => {
    as("manager"); serve("manager"); open("schedule"); await settle();
    expect(screen.getAllByText(/G5\.2/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/G3\.1/).length).toBeGreaterThan(0);
    cleanup(); serve("manager"); open("overview"); await settle();
    expect(screen.getByText(/Học phí tháng/)).toBeTruthy();
  });
  it("receptionist: no tuition anywhere, settings shows only the account", async () => {
    as("receptionist"); serve("receptionist"); open("overview"); await settle();
    expect(screen.queryByText(/Học phí tháng/)).toBeNull();
    cleanup(); serve("receptionist"); open("settings"); await settle();
    expect(screen.getByRole("heading", { name: "Tài khoản" })).toBeTruthy();
    expect(screen.queryByText("Tải file sao lưu")).toBeNull();
  });
});

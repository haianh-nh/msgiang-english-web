export type Role = "admin" | "manager" | "receptionist" | "teacher" | "ta";

/** Same shape as sanitizeUser() in lib/auth.ts. */
export type SessionUser = {
  id: string;
  name: string;
  phone: string;
  email: string;
  roles: Role[];
  status: string;
  mustChangePassword: boolean;
};

export type RouteKey =
  | "overview" | "classes" | "schedule" | "homework" | "evaluation"
  | "teachers" | "tuition" | "makeup" | "payroll" | "settings";

type RouteInfo = { href: string; label: string; short: string; icon: string; labelFor: (u: SessionUser) => string };

const route = (href: string, label: string, icon: string, labelFor?: (u: SessionUser) => string, short?: string): RouteInfo =>
  ({ href, label, short: short ?? label, icon, labelFor: labelFor ?? (() => label) });

export const ROUTES: Record<RouteKey, RouteInfo> = {
  overview: route("/", "Tổng quan", "🏠"),
  classes: route("/lop-hoc", "Lớp học", "🏫"),
  schedule: route("/lich-day", "Lịch dạy", "📅"),
  homework: route("/thu-vien", "Thư viện bài tập", "📚", undefined, "Thư viện"),
  evaluation: route("/danh-gia", "Đánh giá HS", "📊", undefined, "Đánh giá"),
  teachers: route("/nhan-vien", "Nhân viên", "👩‍🏫"),
  tuition: route("/hoc-phi", "Học phí", "💰"),
  makeup: route("/hoc-bu", "Học bù", "🔁"),
  payroll: route("/luong", "Lương", "💵", (u) => (has(u, "admin") ? "Lương nhân viên" : "Lương của tôi"), "Lương"),
  settings: route("/cai-dat", "Cài đặt", "⚙️", (u) => (has(u, "admin") ? "Cài đặt" : "Tài khoản")),
};

const has = (u: SessionUser | null | undefined, r: Role) => !!u?.roles?.includes(r);
const isTeaching = (u: SessionUser) => has(u, "teacher") || has(u, "ta");

const CORE: RouteKey[] = ["overview", "classes", "schedule", "homework", "evaluation"];

/**
 * Menu for a user. Mirrors navItems() in public/v15/app.js, with one fix:
 * admin is checked first, so an admin who also has the teacher role keeps the
 * admin menu (the old code dropped Lớp học/Học phí/Cài đặt for that combination).
 */
export function navFor(u: SessionUser): RouteKey[] {
  // Lương: Admin manages everyone's; every other staff member sees their own.
  if (has(u, "admin") || has(u, "manager")) return [...CORE, "teachers", "tuition", "makeup", "payroll", "settings"];
  // Teachers get "Tài khoản" too: before, they had no way to change their own password.
  if (isTeaching(u)) return [...CORE.filter((k) => k !== "classes"), "makeup", "payroll", "settings"];
  if (has(u, "receptionist")) return [...CORE, "teachers", "makeup", "payroll", "settings"];
  return ["overview"];
}

export const canAccess = (u: SessionUser, key: RouteKey) => navFor(u).includes(key);
export const canTuition = (u: SessionUser | null | undefined) => has(u, "admin") || has(u, "manager");
export const canManage = (u: SessionUser | null | undefined) => has(u, "admin") || has(u, "manager") || has(u, "receptionist");

export function roleLabel(u: SessionUser): string {
  if (has(u, "admin")) return "Admin";
  if (has(u, "manager")) return "Quản lí kiêm giáo viên";
  if (has(u, "receptionist")) return "Lễ tân";
  if (has(u, "ta")) return "TA / Trợ giảng";
  if (has(u, "teacher")) return "Giáo viên";
  return "Người dùng";
}

export function routeKeyForPath(pathname: string): RouteKey | null {
  const p = pathname.replace(/\/+$/, "") || "/";
  for (const [key, info] of Object.entries(ROUTES) as [RouteKey, RouteInfo][]) {
    if (info.href === "/" ? p === "/" : p === info.href || p.startsWith(info.href + "/")) return key;
  }
  return null;
}

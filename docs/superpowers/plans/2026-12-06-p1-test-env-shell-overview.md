# P1 – Môi trường thử + Khung app + Tổng quan · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trang thử (Vercel Preview nhánh `redesign/react`) chạy trên bản sao dữ liệu ở Singapore, có đăng nhập, đổi mật khẩu, khung app React theo vai trò và trang Tổng quan dùng dữ liệu thật.

**Architecture:** Giữ nguyên `app/api/*` và `lib/*` phía server. Thêm route group `app/(auth)` và `app/(app)`; layout server đọc phiên bằng `currentUser()` rồi truyền user vào `SessionProvider` phía client. Dữ liệu client lấy qua SWR gọi API sẵn có. Bản cũ vẫn ở `/index-v15.html`.

**Tech Stack:** Next 16.2, React 19.2, TypeScript 5.7, SWR 2, CSS Modules, Vitest + Testing Library (jsdom), Supabase (project thử `rjkicfyqfmkjirfxrkwd`, ap-southeast-1).

**Spec:** `docs/superpowers/specs/2026-12-06-react-rewrite-design.md`

## Global Constraints
- Không sửa hợp đồng của bất kỳ route nào trong `app/api` ở plan này.
- Project nguồn (bản thật): `jqtzangepgzisupyfosd`. Project thử: `rjkicfyqfmkjirfxrkwd`. Mọi thay đổi tạm trên bản thật (extension `http`) phải gỡ ngay trong cùng task.
- Quyền xem trang khớp đúng `navItems()` ở `public/v15/app.js:4231-4237`.
- Học phí chỉ admin/manager (`canTuition`); lễ tân không bao giờ thấy số tiền.
- Màu thương hiệu `--red: #d91633`, `--red-dark: #9f1239`, nền `#fff7f9`, viền `#ffd1da`; logo `/v15/assets/logo-msgiang.webp`.
- Giờ "hôm nay" theo giờ Việt Nam (UTC+7) bất kể múi giờ server/trình duyệt.
- Mọi chữ hiển thị bằng tiếng Việt.

## Review Focus
1. Phiên hết hạn giữa chừng (API trả 401) → chuyển về `/login?next=<trang hiện tại>`, không treo trang trắng. Test ở Task 4.
2. Lễ tân gõ thẳng `/hoc-phi` → về `/` và không có request nào tới `/api/tuition/*`. Test ở Task 5.
3. Đăng nhập lúc 23:30–23:59 giờ VN (UTC 16:30+) → "hôm nay" vẫn là ngày VN, không nhảy sang ngày UTC. Test ở Task 8.
4. Tài khoản có `mustChangePassword` mở bất kỳ trang nào → luôn bị đưa tới `/doi-mat-khau`. Test ở Task 5.
5. Một API của Tổng quan lỗi (500) → các thẻ khác vẫn hiện, thẻ lỗi hiện "Không tải được" + nút thử lại. Test ở Task 8.

---

### Task 1: Dựng schema bản thử giống hệt bản thật

**Files:**
- Create: `scripts/test-env/dump-schema.sql` (truy vấn catalog sinh DDL)
- Create: `supabase/test-env/0001_schema_from_prod.sql` (DDL sinh ra, commit để tái lập)

**Interfaces:**
- Produces: project `rjkicfyqfmkjirfxrkwd` có cùng bảng/cột/khoá/chỉ mục/hàm/trigger/policy/publication realtime với bản thật, schema `public` và `storage.buckets`.

- [ ] **Step 1:** Chạy `dump-schema.sql` trên bản thật (execute_sql, chỉ đọc catalog): sinh `CREATE TABLE` (cột, kiểu, default, not null), `pg_get_constraintdef` cho mọi constraint (PK trước, FK sau cùng), `pg_indexes.indexdef` (bỏ index của PK/unique đã có), `pg_get_functiondef` cho 43 hàm `public`, `pg_get_triggerdef`, policy từ `pg_policies`, `ALTER TABLE … ENABLE ROW LEVEL SECURITY` theo `relrowsecurity`, danh sách bảng trong publication `supabase_realtime`, extension đang bật, 2 bucket (`exercise-library` private, `official-exercise-library` public).
- [ ] **Step 2:** Ghép thành `supabase/test-env/0001_schema_from_prod.sql` theo thứ tự: extensions → tables → PK/unique → functions → FK/check → indexes → triggers → RLS + policies → publication → buckets.
- [ ] **Step 3:** apply_migration lên project thử.
- [ ] **Step 4: Verify** – cùng một truy vấn đếm trên 2 project phải ra kết quả bằng nhau: số bảng public (37), số cột, số constraint theo loại, số index, số hàm (43), số trigger, số policy, số bảng trong publication, số bucket (2).
- [ ] **Step 5: Commit** `chore(test-env): schema clone of production for msgiang-test`

### Task 2: Chép dữ liệu + file thư viện sang bản thử

**Files:**
- Create: `supabase/test-env/functions/import-rows/index.ts` (Edge Function nhận `{table, rows}` và upsert bằng service role; chỉ chấp nhận header `x-import-secret` khớp secret của function; từ chối nếu bảng không thuộc danh sách 37 bảng public)
- Create: `scripts/test-env/push-from-prod.sql` (mẫu truy vấn đẩy theo trang 200 dòng qua `extensions.http`)

**Interfaces:**
- Consumes: schema Task 1.
- Produces: dữ liệu bản thử = bản thật tại thời điểm chép; 13 file storage có mặt ở cùng `storage_bucket`/`storage_path`.

- [ ] **Step 1:** Deploy `import-rows` lên project thử, đặt secret `IMPORT_SECRET` ngẫu nhiên.
- [ ] **Step 2:** Bật tạm `http` trên bản thật; đẩy từng bảng theo thứ tự phụ thuộc FK (bảng không có FK trước), mỗi lần 200 dòng, `to_jsonb(row)`.
- [ ] **Step 3:** File: cả 13 file (9,9 MB) nằm ở bucket public `official-exercise-library`. Thêm nhánh `{action:"copy-file", path}` vào `import-rows`: tải `https://jqtzangepgzisupyfosd.supabase.co/storage/v1/object/public/official-exercise-library/<path>` rồi upload cùng `path`, cùng `contentType`, vào bucket cùng tên của bản thử. Bản thật gọi nhánh này cho từng dòng `storage.objects`.
- [ ] **Step 4:** Đặt lại sequence (`setval` theo `max(id)`) cho mọi cột identity/serial.
- [ ] **Step 5:** Gỡ `http` trên bản thật; xoá secret của function.
- [ ] **Step 6: Verify** – với mỗi bảng: `count(*)` và `md5(string_agg(t::text, '' order by <pk>))` bằng nhau ở 2 project; `storage.objects` có 13 dòng cùng `name`, cùng `metadata->>'size'`.
- [ ] **Step 7: Commit** `chore(test-env): data copy tooling`

### Task 3: Preview trỏ vào bản thử, server chạy ở Singapore

**Files:**
- Create: `vercel.json` với `{ "regions": ["sin1"] }`

- [ ] **Step 1:** Hải Anh đặt trên Vercel (Settings → Environment Variables, môi trường **Preview**, nhánh `redesign/react`): `NEXT_PUBLIC_SUPABASE_URL=https://rjkicfyqfmkjirfxrkwd.supabase.co`, `SUPABASE_SERVICE_ROLE_KEY=<secret key của msgiang-test>`, `SESSION_DAYS=14`.
- [ ] **Step 2:** Push nhánh; chờ Preview build xanh.
- [ ] **Step 3: Verify** – mở `<preview>/index-v15.html`, đăng nhập bằng tài khoản thật; `/api/health` trả ok; log Supabase của project thử có request, project thật không có request từ domain preview.
- [ ] **Step 4: Commit** `chore: run serverless functions in sin1`

### Task 4: Nền tảng client – gọi API, vai trò, điều hướng

**Files:**
- Modify: `package.json` (thêm `swr@2`, dev: `vitest@3`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`; script `"test": "vitest run"`; `verify` chạy thêm `npm test`)
- Create: `vitest.config.ts`, `lib/client/api.ts`, `lib/client/roles.ts`, `lib/client/vn-time.ts`
- Test: `tests/client/api.test.ts`, `tests/client/roles.test.ts`, `tests/client/vn-time.test.ts`

**Interfaces:**
- Produces:
  - `type Role = "admin"|"manager"|"receptionist"|"teacher"|"ta"`; `type SessionUser = { id: string; name: string; phone: string; email: string; roles: Role[]; status: string; mustChangePassword: boolean }` (đúng `sanitizeUser`).
  - `class ApiError extends Error { status: number }`; `apiGet<T>(path: string): Promise<T>`; `apiPost<T>(path: string, body?: unknown): Promise<T>`; `swrFetcher = apiGet`. Lỗi lấy từ `body.error`. 401 → `window.location.assign("/login?next=" + encodeURIComponent(location.pathname))` rồi ném `ApiError`.
  - `type RouteKey = "overview"|"classes"|"schedule"|"homework"|"evaluation"|"teachers"|"tuition"|"makeup"|"settings"`; `ROUTES: Record<RouteKey, { href: string; label: string; icon: string }>` với href `/`, `/lop-hoc`, `/lich-day`, `/thu-vien`, `/danh-gia`, `/giao-vien`, `/hoc-phi`, `/hoc-bu`, `/cai-dat`; `navFor(user: SessionUser): RouteKey[]`; `canAccess(user, key): boolean`; `canTuition(user): boolean`; `roleLabel(user): string`.
  - `vnToday(now?: Date): string` (YYYY-MM-DD), `vnWeekday(now?: Date): number` (1=Thứ 2 … 7=CN), `vnMonth(now?: Date): string` (YYYY-MM).

- [ ] **Step 1: Write failing tests**
  - `navFor` khớp `navItems()` cũ cho 6 trường hợp: teacher → `[overview,schedule,homework,evaluation,makeup]`; ta → giống teacher; teacher+manager → `[overview,classes,schedule,homework,evaluation,teachers,tuition,makeup,settings]`; receptionist → `[overview,classes,schedule,homework,evaluation,teachers,makeup,settings]`; manager → như teacher+manager; admin → như manager, nhãn settings là "Cài đặt" (các vai trò khác "Tài khoản").
  - `canTuition` true chỉ khi có admin hoặc manager; receptionist+teacher → false.
  - `apiGet` khi fetch trả 401 gọi `location.assign("/login?next=%2Fhoc-bu")` (pathname `/hoc-bu`) và reject `ApiError` status 401; khi 500 với `{error:"X"}` reject message "X".
  - `vnToday(new Date("2026-12-06T16:59:00Z"))` = `"2026-12-06"`, `vnToday(new Date("2026-12-06T17:00:00Z"))` = `"2026-12-07"`; `vnWeekday(new Date("2026-12-06T05:00:00Z"))` = 7.
- [ ] **Step 2:** `npm test` → FAIL (module chưa có).
- [ ] **Step 3:** Cài đặt các hàm trên.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5: Commit** `feat(client): api client, roles and Vietnam time helpers`

### Task 5: Phiên và chặn trang theo vai trò

**Files:**
- Create: `app/(app)/layout.tsx` (server), `lib/client/session.tsx` (client provider), `lib/server/guard.ts`
- Delete: `app/page.tsx`, `app/app/page.tsx`, `app/dashboard/page.tsx` (thay bằng route mới; `/app` và `/dashboard` → redirect `/` trong `next.config.mjs`)
- Test: `tests/server/guard.test.ts`

**Interfaces:**
- Consumes: `currentUser()`, `sanitizeUser()` từ `lib/auth.ts`; `canAccess` từ Task 4.
- Produces:
  - `resolveAccess(user: SessionUser | null, key: RouteKey): { redirect: string } | { ok: true }` — null → `/login?next=<href>`; `mustChangePassword` → `/doi-mat-khau`; không có quyền → `/`.
  - `requirePage(key: RouteKey): Promise<SessionUser>` (server, gọi `redirect()` theo `resolveAccess`). Mỗi `page.tsx` của `(app)` gọi dòng đầu.
  - `<SessionProvider user={SessionUser}>`, `useSession(): { user: SessionUser; logout(): Promise<void> }` — `logout` POST `/api/auth/logout` rồi về `/login`.

- [ ] **Step 1: Failing tests** cho `resolveAccess`: null+`hoc-phi` → `/login?next=%2Fhoc-phi`; receptionist+`tuition` → `/`; teacher+`classes` → `/`; user `mustChangePassword` + `overview` → `/doi-mat-khau`; admin+`tuition` → ok.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Cài `resolveAccess`, `requirePage`, layout, provider.
- [ ] **Step 4:** `npm test` → PASS; `npx tsc --noEmit` sạch.
- [ ] **Step 5: Commit** `feat: session provider and role-based page guard`

### Task 6: Trang Đăng nhập và Đổi mật khẩu

**Files:**
- Create: `app/(auth)/login/page.tsx`, `app/(auth)/doi-mat-khau/page.tsx`, `features/auth/LoginForm.tsx`, `features/auth/ChangePasswordForm.tsx`, `features/auth/auth.module.css`
- Delete: `app/login/page.tsx` (cũ, redirect sang v15)
- Test: `tests/features/auth.test.tsx`

**Interfaces:**
- Consumes: `POST /api/auth/login` body `{ phone, password }` → `{ ok, user }` hoặc `{ error }`; `POST /api/auth/change-password` body `{ password }` (≥6 ký tự) → `{ ok }`.
- Produces: đăng nhập xong `router.replace(next ?? "/")` (chỉ nhận `next` bắt đầu bằng `/` và không bắt đầu bằng `//`); nếu `user.mustChangePassword` → `/doi-mat-khau`.

- [ ] **Step 1: Failing tests:** submit trống → hiện "Nhập số điện thoại và mật khẩu" và không gọi fetch; API 401 `{error:"Sai thông tin đăng nhập"}` → hiện đúng chữ đó, nút bật lại; thành công với `next=/hoc-bu` → replace `/hoc-bu`; `next=//evil.com` → replace `/`; đổi mật khẩu 2 ô khác nhau → "Hai mật khẩu không khớp"; dưới 6 ký tự → "Mật khẩu mới tối thiểu 6 ký tự".
- [ ] **Step 2:** FAIL. **Step 3:** cài. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(auth): login and forced password change pages`

### Task 7: Khung app (sidebar, thanh dưới, topbar)

**Files:**
- Create: `app/styles/tokens.css` (biến màu/khoảng cách/bo góc/đổ bóng từ `public/v15/app.css`), `components/shell/AppShell.tsx`, `components/shell/Sidebar.tsx`, `components/shell/BottomNav.tsx`, `components/shell/Topbar.tsx`, `components/shell/shell.module.css`, `components/ui/{Button,Card,EmptyState,ErrorState,Skeleton}.tsx` + `ui.module.css`
- Modify: `app/layout.tsx` (import tokens, `<meta name="viewport" …viewport-fit=cover>`, theme-color `#d91633`), `app/globals.css` (chỉ reset + tokens)
- Test: `tests/components/shell.test.tsx`

**Interfaces:**
- Consumes: `navFor`, `ROUTES`, `roleLabel`, `useSession`.
- Produces: `<AppShell>{children}</AppShell>` dùng trong `(app)/layout.tsx`; `<ErrorState message onRetry />`, `<Skeleton lines />`, `<Card title icon href? />`, `<EmptyState text />`.

- [ ] **Step 1: Failing tests:** receptionist → link hiển thị đúng 8 mục, không có "Học phí"; link của trang hiện tại có `aria-current="page"`; nút "Đăng xuất" gọi `logout`; BottomNav hiển thị tối đa 5 mục chính + "Thêm" mở danh sách còn lại khi có >5 mục.
- [ ] **Step 2:** FAIL. **Step 3:** cài; ≥1024px sidebar cố định 248px, <1024px ẩn sidebar, hiện BottomNav cố định đáy có `padding-bottom: env(safe-area-inset-bottom)`. **Step 4:** PASS.
- [ ] **Step 5: Commit** `feat(shell): responsive app shell with role-based navigation`

### Task 8: Trang Tổng quan dùng dữ liệu thật

Bản cũ (`public/v15/modules/dashboard.js`) hiển thị thông báo/việc cần làm **viết cứng** (vd "Còn một số đánh giá tháng đang lưu nháp" dù không có dữ liệu) và đếm `db.submissions` của bản demo — ghi vào `docs/audit/overview.md` như lỗi logic đã sửa.

**Files:**
- Create: `app/(app)/page.tsx`, `features/overview/derive.ts`, `features/overview/OverviewPage.tsx`, `features/overview/overview.module.css`, `docs/audit/overview.md`
- Create: `tests/fixtures/classes.json`, `tests/fixtures/makeup-state.json`, `tests/fixtures/tuition-state.json` (dựng từ dữ liệu bản thử, đúng shape route trả về; bỏ tên thật, thay bằng tên giả)
- Test: `tests/features/overview.test.ts`, `tests/features/overview-page.test.tsx`

**Interfaces:**
- Consumes: `GET /api/classes` → `{ classes, teachers }`; `GET /api/makeup/state?month=<vnMonth>`; `GET /api/tuition/state?month=<vnMonth>` (chỉ gọi khi `canTuition`).
- Produces:
  - `todaySessions(classes, user, today: string): Array<{ classId; className; start: string; end: string; room?: string }>` — lớp đang học có lịch đúng `vnWeekday(today)`, giáo viên/TA chỉ thấy lớp mình phụ trách, quản lí/lễ tân/admin thấy tất cả; sắp theo giờ bắt đầu.
  - `classStats(classes, user): { classCount: number; studentCount: number }` — chỉ lớp đang hoạt động trong phạm vi user.
  - `makeupPending(state): number` — số lượt vắng chưa xếp bù (gồm tồn đọng các tháng trước).
  - `tuitionSummary(state): { unpaidCount: number; unpaidAmount: number }`.

- [ ] **Step 1: Failing tests (derive):** với fixtures — giáo viên A chỉ thấy lớp của A trong `todaySessions`; `today="2026-12-07"` (Thứ 2) trả lớp có lịch thứ 2 sắp theo giờ; lớp đã kết thúc không tính trong `classStats`; `makeupPending` = số đếm tay từ fixture; `tuitionSummary` = số đếm tay từ fixture.
- [ ] **Step 2: Failing tests (page):** lễ tân → không render thẻ Học phí và không gọi `/api/tuition/state`; `/api/makeup/state` trả 500 → thẻ Học bù hiện "Không tải được" + nút "Thử lại", thẻ Lịch hôm nay vẫn hiện; không có lớp hôm nay → "Hôm nay không có lớp"; mỗi thẻ là link tới trang tương ứng (`/lich-day`, `/hoc-bu`, `/hoc-phi`, `/lop-hoc`).
- [ ] **Step 3:** FAIL. **Step 4:** cài; lời chào "Xin chào, {tên}" + ngày VN dạng "Chủ nhật, 06/12/2026". **Step 5:** PASS.
- [ ] **Step 6: Commit** `feat(overview): real-data dashboard as the home page`

### Task 9: Lên trang thử và kiểm tra thật

- [ ] **Step 1:** `npm run verify` (audit cũ + smoke cũ + `npm test` + build) xanh.
- [ ] **Step 2:** Push `redesign/react`; Preview build xanh.
- [ ] **Step 3:** Trên Preview bằng trình duyệt: đăng nhập admin → Tổng quan hiện số liệu khớp truy vấn SQL trên bản thử (số lớp, số học sinh, số chờ bù, số chưa đóng học phí); thu cửa sổ 390px → thanh dưới hiện, không thanh cuộn ngang; mở `/hoc-phi` bằng tài khoản lễ tân (nếu có trên bản thử) → về `/`; `/index-v15.html` vẫn chạy.
- [ ] **Step 4:** Chụp màn hình desktop + mobile gửi Hải Anh.

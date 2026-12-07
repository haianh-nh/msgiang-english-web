# Ms.Giang English Center — quản lý trung tâm

Next.js 16 (App Router) + React 19, dữ liệu ở Supabase (Singapore), chạy trên Vercel (`sin1`).
Web thật: https://msgiangenglish.vercel.app

## Cấu trúc
- `app/(app)/…` – các trang sau đăng nhập; Tổng quan là `/`.
- `app/(auth)/…` – đăng nhập, đổi mật khẩu.
- `app/api/…` – API; mọi route tự kiểm tra phiên và quyền (`lib/auth.ts`, `lib/server/*`).
- `features/<mục>/` – giao diện + quy tắc tính toán (`derive.ts`) của từng mục.
- `components/` – khung trang và hộp thoại dùng chung.
- `tests/` – Vitest + Testing Library.
- `docs/audit/` – lỗi đã tìm và cách sửa theo từng mục; `docs/superpowers/` – thiết kế và kế hoạch.
- `supabase/migrations/` – lịch sử schema.

## Biến môi trường
`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (chỉ dùng ở server), `SESSION_DAYS` (tùy chọn).

## Kiểm tra trước khi đưa lên
```bash
npm ci
npm run verify   # tsc + test + build
```
`/api/version` cho biết commit đang chạy và cơ sở dữ liệu đang nối.

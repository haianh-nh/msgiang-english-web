# Switch-over (2026-12-07) and final review

## Switch-over
- Production database moved from Sydney (`jqtzangepgzisupyfosd`, kept untouched as backup) to Singapore (`rjkicfyqfmkjirfxrkwd`).
- Data copied table by table from Sydney through a one-time Edge Function (FK/trigger checks off while inserting); 30 tables / 7,368 rows matched by count + md5 before and after the env switch. The 13 library files were already identical.
- Vercel: `NEXT_PUBLIC_SUPABASE_URL` had been saved as a Secret, which Vercel refuses to edit with a public prefix; it was recreated as Config. `/api/version` reports `database: rjkicf`.
- The old UI (`public/v15`, `index-v*.html`) was removed; old URLs redirect to `/`. Excel import was ported to Lớp học.
- The Preview of `redesign/react` now uses the production database too: testing there changes real data.

## Final review fixes
- **No limit on wrong passwords**: 6-digit temporary passwords could be guessed. After 5 failures in 15 minutes the account is refused (429) until the window passes; a success clears the counter (`lib/server/login-throttle.ts`, rows in `official_audit_logs`).
- API routes only the old UI used were removed (`users`, `users/[id]/reset-password` — a second Admin password-reset path —, `v48-state`, `bootstrap`, `attendance/state`, `class-makeup/visible`, `staff/overview`, `teachers/[id]/classes`, `realtime/config`).
- Checked: every API route except login/logout/me/version requires a session; tuition routes require Admin/Quản lí; session cookie is httpOnly, SameSite=Lax, Secure; bcrypt cost 12.

## Later
- Pause the Sydney project after ~2 weeks of stable use.
- Delete the unused Production env `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- If a separate test site is needed again, create a new test database for Preview.

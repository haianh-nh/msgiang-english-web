# Giáo viên / Cài đặt — audit

## Security fixes (server)
- **Reset password (Lễ tân/Quản lí → Admin):** any canManage user could reset an Admin's password and read the new one = account takeover. Now only an Admin may reset/edit/delete Admin, Quản lí or Lễ tân accounts (`lib/server/staff-policy.ts`). Reset also signs the account out everywhere and refuses your own account.
- **"Create teacher" with an existing phone** overwrote that account's password and roles (an Admin's included) and returned the new password. Now 409; existing accounts are edited or reset explicitly. A chosen password in the request is ignored; temp passwords use `crypto.randomInt`.
- **Edit without roles** reset the account to `teacher` (e.g. a Quản lí lost the role when the note was edited). Missing roles keep the current ones; non-admins can only grant teacher/TA and roles they cannot grant are kept.
- **Self lock-out:** you cannot set yourself inactive or drop your own Admin role.
- **Phone change** onto a phone owned by another account is refused (409).
- **Change password** did not ask for the current password: anyone with an open session (shared office PC) could take the account. Now required, except during the must-change flow right after a reset. New password must differ; other sessions are signed out.
- **Backup export** included `password_hash` of every user. Stripped.

## UI
- `/giao-vien`: cards with role, contact, active classes (links to class), "chưa đổi mật khẩu" and "đã nghỉ" flags; filter by name/SĐT, role, status; add (temp password shown once), edit (roles sent only when changed), reset password, delete (warns which active classes lose the teacher; suggests "Đã nghỉ" instead).
- `/cai-dat`: Admin — center name, đơn giá, sĩ số (only changed keys are saved), backup download. Everyone — change password with current password.
- Teachers/TA now have the "Tài khoản" menu item: before, they had no way to change their own password.

## Notes
- Changing đơn giá re-prices every month that has no invoice snapshot (not sent, not paid), arrears included. The settings screen says so.
- The old UI (`public/v15`) does not send `currentPassword`; its change-password form only works in the must-change flow. It is retired at switch-over.

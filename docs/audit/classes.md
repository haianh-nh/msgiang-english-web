# Audit: Lớp học (P5)

Verified on the Preview (test database): 20 active classes · 173 students, same as Tổng quan and SQL.
Edited a student's note on the Preview (saved, then cleared again).

## New
- Edit student details (name, parent, phone, other contact, note): `PATCH /api/students/[id]`,
  Admin/Quản lí/Lễ tân only, refused for ended classes. Requested by the school.
- Class detail is its own sub-page `/lop-hoc/[id]` (old app: a popup).

## Old bugs fixed
1. Deleting a class asked for the password but compared it in the browser against a cached copy; the API itself
   accepted any request. The server now checks the password.
2. Deleting a student left upcoming makeup placements: the seat stayed taken and the receiving lesson showed a
   nameless row. Upcoming placements are cancelled first.
3. The "future makeup" check when changing a class schedule used the server's UTC date.
4. Student order jumped after an edit; the list is now sorted by name.

## Notes
- The old screen on this Preview (/index-v15.html) can no longer delete classes (no password sent); it is retired at switch-over.
- Import from Excel stays on the old screen for now (linked from the page).

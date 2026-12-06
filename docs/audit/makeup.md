# Audit: Học bù (P4)

Verified on the Preview (test database), month 12/2026: Lượt vắng 7 · Chờ xếp 5 · Đã xếp 1 · Đã học bù 1,
same as SQL over absences of existing students. Placed the test absence into G3.3 06/12 17:00, then cancelled it:
plan → cancelled, absence → pending.

## Old bugs fixed
1. Any logged-in account (any teacher/TA) could cancel any makeup placement through the API. Now the same rule as
   placing: Admin/Quản lí/Lễ tân or the teacher/TA of the receiving class.
2. Cancelling a placement that was already cancelled, or one the student had attended, put the absence back to
   "Chờ xếp" so it could be made up twice. Now refused (409).
3. Teachers saw nameless rows for students of other classes; the API now returns names.
4. The default month used the server's UTC date (wrong between 00:00 and 07:00 Vietnam time).
5. Absence labels mixed two formats (with/without year); now one format from the session key.
6. "Lượt vắng" counted students deleted from the system while the lists hid them; the count now matches the lists.

## Notes
- Placement now starts from the student (Học bù → Xếp → pick a day and a lesson), instead of from a lesson in
  the timetable; several students can be placed into one lesson at once.
- Tutoring creation was covered by tests, not run on the Preview (it would add a class to the test data).
- Re-cancel/attended guards were checked in code and tests; the live negative test was not run.

# Audit: Lịch dạy + Điểm danh (P2)

Verified on the Preview (test database msgiang-test), week 30/11–06/12/2026:

- Session count matches SQL: 37 regular + 3 tutoring = 40 cards (31 done, 6 not yet, 3 unattended, 0 cancelled).
- Test save on G1.1 Sun 06/12 09:00 (one student absent, note "test P2"): 12 attendance rows written,
  `official_absence_records` got a pending absence generated from attendance, same as the old app.

## Old bugs fixed in the rewrite

1. Session status used the browser's local time; now always Vietnam time (UTC+7).
2. Tutoring/makeup cards showed "0 HS" because their students come from makeup plans; the count now uses the real roster.
3. A teacher could see makeup students from other classes as nameless rows; the API now returns their names (`makeupStudents`).
4. Double-clicking "Lưu" could send two saves; now guarded.
5. A failed save cleared the teacher's choices; now the choices stay and the server error is shown.

## Still open (later stages)

- The server trusts the roster the browser sends; to be checked server-side before switch-over.
- Cancel lessons, create class makeups / tutoring, add manual makeups in the popup: P3 (old UI link shown meanwhile).

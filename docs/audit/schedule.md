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

6. Server trusted the browser for the session: a teacher could send today's date with an older session's key and
   edit a locked day. The key must now match date/day/time (all 492 stored keys follow the format).
7. Server trusted the roster: any student id could be written into a class. Official rows must be students of the class,
   makeup rows need a plan for that session (or be added in the same request).
8. A lesson with saved attendance could be cancelled, crediting next month's tuition for a lesson that happened. Refused now.
9. A class makeup could be created for a lesson that was never cancelled, and its weekday came from the browser. Both fixed.

P3 verified on the Preview: cancel G4.1 Mon 07/12 → 14 credits of 70 000 for 2027-01; makeup 14/12 17:00 saved;
re-open → makeup cancelled, 14 credits cancelled. Guard checks answered 400/409 as expected.

## Still open (later stages)

- Tutoring classes and assigning pending absences into a lesson: moved to the Học bù stage (they need the pending list).
- Manual makeup inside the attendance popup (old UI only, managers): Học bù stage.

# Payroll — November 2026 check (read-only, production data, 7/12/2026)

Method: production rows for November (classes + schedules, dạy bù/học kèm, cancellations, attendance)
were fed through `lessonsOfMonth` + `computePayroll`, and taught hours per person were compared with an
independent count straight from `official_attendance_sessions` (saved sessions × class teacher/TA).

| Person | Role | Hours in app (incl. unattended) | Unattended lessons | Attended hours = SQL count |
|---|---|---|---|---|
| Ms. Kate | teacher, manager | 65.5 | 1 | 64 ✓ |
| Ms Ánh | TA | 60.5 | 3 | 56 ✓ |
| Ms Chi - Luna | teacher | 55 | 1 | 53.5 ✓ |
| Ms Bích - Lilly | teacher | 26 | 0 | 26 ✓ |
| Ms Dung - Hana | teacher | 22 | 2 | 19 ✓ |
| Ms Ngọc Bích - Sophie | teacher | 15.5 | 0 | 15.5 ✓ |
| Ms Giang | admin | — (Admin has no payroll) | 2 | — |

Finding fixed during the check: 3 attendance records were saved under a time slot the current schedule no
longer generates (G4.1 5/11 17:00, G6.2 22/11 and 29/11 15:30). They were not counted; the loader now
counts every saved attendance session (test: "a lesson with saved attendance counts even when today's
schedule no longer has that slot").

Blocking close of November (6 past lessons without attendance):
- Likely duplicates of moved lessons — cancel as "Trung tâm nghỉ": G4.1 5/11 17:30 (taught 17:00),
  G6.2 20/11 and 27/11 18:30 (taught Sun 22/11 and 29/11 15:30).
- Need attendance or cancellation: G3.3 1/11 17:00, G6.1 6/11 17:00, G7 14/11 16:30.

No pay rates are set yet, so every row shows "Chưa có thông tin lương" until Admin enters them.
Late penalty applies from 8/12/2026; November has none.

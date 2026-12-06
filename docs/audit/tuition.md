# Audit: Học phí (P6)

Preview (test database), 12/2026: 173 students billed, total 122.050.000đ, credits 1.540.000đ, old debt 250.000đ
(one unpaid August material fee, counted as debt by the old app too). The two other unpaid old invoices belong to
students deleted from the system and are not billed (same as before).

## Old bugs fixed
1. Old debt double-counted: each unpaid month's stored total already includes the debt it carried, and the debt of a
   later month summed those totals, so with two unpaid months in a row the oldest month was counted twice
   (e.g. 630k + 1.26M instead of 630k + 630k). Now each month's own charge (currentAmount) is summed. No student is
   affected today (all stored snapshots have currentAmount; current totals unchanged), it would have hit as soon as two
   consecutive months were sent and left unpaid.
2. "Đã nộp" with old debt copied this month's snapshot onto the older months it settled (seen in data: July 2026 of one
   student stores August's numbers). Older months now keep their own record.
3. Invoice snapshots and the list of months settled by "Đã nộp" came from the browser; the server now computes both
   from the same calculation as the screen (a client list can only narrow the months).
4. A material fee changed after the invoice was sent left the stored invoice stale (later "nợ cũ" used the old amount);
   the invoice is refreshed now.
5. Write routes defaulted to the UTC month (wrong between 00:00 and 07:00 Vietnam time).

## Behaviour notes
- "Chưa đóng" filter leaves out students with nothing to pay this month (0đ); "Chưa gửi" filter is new.
- "Bỏ nộp" needs a second click. It reverts only the selected month (as before): older months settled together stay paid.
- Ended classes with no billing this month no longer appear as 0đ rows.
- Class order follows the Lớp học page (by grade, 1-1 classes last).

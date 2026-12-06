# Audit: Đánh giá (P7)

Data: the feature was barely used (2 drafts, July 2026), so the screen was rebuilt freely.

## Old bugs fixed
1. A student nobody had evaluated showed 3.0/5 (the default scores), and class averages counted those students as 3/5.
   Now: "Chưa đánh giá", and averages use evaluated students only.
2. The row button "Gửi" published an evaluation nobody had written (all 3/5, empty comments). Publishing now needs an
   overview comment, checked in the screen and on the server.
3. Ended classes appeared in every month; now a class shows only in the months it ran.
4. Long comments were cut silently on the parent image; they now end with "…".
5. Default month used UTC.
6. Shared dialog bug (also affected the attendance and cancel/makeup dialogs): focus jumped to the close button whenever
   the screen re-rendered (every keystroke in some dialogs, every minute on Lịch dạy); the next space key closed the
   dialog and lost what was typed. Focus is now set once when a dialog opens.

## Notes
- "Lưu và đánh dấu đã gửi" records the status; sending is done by downloading the image and sending it via Zalo.
- Closing with unsaved changes asks first.
EOF

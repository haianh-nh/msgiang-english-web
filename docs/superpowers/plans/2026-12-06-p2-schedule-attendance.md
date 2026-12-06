# P2 – Lịch dạy + Điểm danh · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Trang `/lich-day`: thời khóa biểu tuần (bảng trên máy tính, danh sách theo ngày trên điện thoại), trạng thái từng buổi, và popup Điểm danh lưu qua `/api/attendance/save` với đúng luật mở/khóa của bản cũ.

**Architecture:** Dữ liệu từ `GET /api/classes` + `GET /api/schedule/state?start=<Thứ 2>&end=<Thứ 2 tuần sau>`. Logic thuần trong `features/schedule/*.ts` (có test), UI trong `features/schedule/*.tsx`. Ghi qua API sẵn có; API chỉ được **thêm** trường mới.

**Spec:** `docs/superpowers/specs/2026-12-06-react-rewrite-design.md` (mục 5.4 bước 2)

## Phạm vi
- Có: xem tuần (chuyển tuần, chọn ngày), trạng thái Chưa dạy/Đang dạy/Đã dạy/Chưa điểm danh/Nghỉ/Dạy bù/Học kèm, đếm theo trạng thái, popup điểm danh (học sinh chính thức + học sinh học bù đã xếp), ghi chú, lưu, Admin/Quản lí/Lễ tân sửa điểm danh đã khóa.
- Để P3 (vẫn làm được ở giao diện cũ, có nút dẫn sang): cho lớp nghỉ buổi, tạo buổi dạy bù cả lớp, tạo lớp học kèm, thêm học bù thủ công / thêm học bù vào buổi đã đóng ngay trong popup.

## Global Constraints
- Session key giữ nguyên định dạng `${classId}|${date}|${day}|${start}-${end}` (đã dùng trong DB).
- Luật cửa sổ (theo `attendanceWindowInfo`/`attendanceCanEditSession` cũ, giờ VN): mở từ giờ bắt đầu đến 23:59 ngày học; giáo viên/TA chỉ lưu trong cửa sổ; Admin/Quản lí/Lễ tân lưu/sửa bất kỳ lúc nào **sau** giờ bắt đầu; không ai lưu trước giờ bắt đầu; buổi nghỉ không điểm danh.
- Lưu gửi đủ mọi học sinh trong danh sách; dòng chưa chọn mặc định "Có mặt" (như bản cũ).
- Không đổi hợp đồng API; chỉ thêm trường `makeupStudents` vào `/api/schedule/state`.

## Review Focus
1. Giáo viên mở popup buổi có học sinh học bù từ lớp khác → tên học sinh phải hiện (API `classes` của giáo viên không có học sinh lớp khác) — test ở Task 1/3.
2. Buổi đã lưu, giáo viên mở lại ngày hôm sau → chỉ xem, không có nút lưu; Admin thấy "Sửa điểm danh" — test Task 2.
3. Bấm Lưu hai lần liên tiếp → chỉ một request — test Task 4.
4. Lưu lỗi (403/409) → giữ nguyên lựa chọn đang chọn, hiện đúng thông báo server — test Task 4.
5. Tuần có buổi nghỉ + buổi dạy bù thay → buổi gốc hiện "Nghỉ", buổi bù hiện ở ngày bù — test Task 2.

### Task 1: API – tên học sinh học bù
- Modify `app/api/schedule/state/route.ts`: sau khi có `makeupPlans`, tra `official_students(id,name,class_id)` + tên lớp cho mọi `studentId` trong plans của tuần, trả thêm `makeupStudents: Record<studentId, {id,name,classId,className}>` (cả nhánh RPC và legacy).
- Verify: gọi API trên Preview, có trường mới; giao diện cũ vẫn chạy.

### Task 2: Logic tuần (`features/schedule/week.ts`)
- `weekStartOf(ymd): string` (Thứ 2), `weekDays(weekStart)`.
- `buildWeekSessions({classes, teachers, schedule, user, weekStart}): WeekSession[]` — buổi thường từ lịch lớp (lọc theo phạm vi user như Tổng quan), buổi dạy bù/học kèm từ `classMakeupSessions`, đánh dấu buổi nghỉ.
- `sessionStatus(s, nowMs, attendanceSessions): {key, label}` — cancelled / todo / live / done / unattended (đã qua giờ kết thúc mà chưa lưu).
- Tests: tuần qua tháng, buổi nghỉ, buổi bù, trạng thái theo giờ VN, giáo viên chỉ thấy lớp mình.

### Task 3: Logic điểm danh (`features/schedule/attendance.ts`)
- `attendanceWindow(s, nowMs)`, `canEditAttendance(user, s, record, forceEdit, nowMs)`.
- `buildRoster(s, classes, schedule)` — chính thức + học bù (scheduled, completed, và cancelled-do-vắng).
- `buildSavePayload(s, roster, draft, capacity)`.
- Tests: các luật ở Global Constraints, roster có học sinh lớp khác qua `makeupStudents`.

### Task 4: Giao diện
- `features/schedule/SchedulePage.tsx` (+ css), `AttendanceDialog.tsx`; `app/(app)/lich-day/page.tsx`.
- Tests: đếm trạng thái, mở popup, chọn Vắng + ghi chú → payload đúng; nút lưu chống bấm đúp; lỗi server giữ lựa chọn; giáo viên ngoài giờ không có nút lưu.

### Task 5: Kiểm tra trên Preview
- Đối chiếu số buổi trong tuần với SQL; lưu một điểm danh thử trên database thử và kiểm tra bảng `official_attendance_rows`/`official_absence_records`; chụp máy tính + điện thoại.

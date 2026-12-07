# Lương nhân viên — thiết kế

Ngày: 2026-12-07 · Trạng thái: đã chốt các câu hỏi (23:17)

## Mục đích
Tính lương tháng cho mọi nhân viên (trừ Admin) từ giờ dạy thực tế trên web, ghi nhận dạy thay, phạt điểm danh muộn, hoàn tiền mua đồ; Admin chốt và chuyển tiền bằng QR ngân hàng của từng người. Bắt đầu từ **tháng 11/2026** (trả ngày 10/12).

## Không làm
Thuế TNCN, bảo hiểm, chấm công giờ hành chính, tự động chuyển tiền (Admin quét QR bằng app ngân hàng).

## Đối tượng và quyền
| | Admin | Quản lí / Lễ tân / GV / TA |
|---|---|---|
| Có lương | không | có |
| Xem lương | tất cả | chỉ của mình |
| Sửa mức lương, ngân hàng, QR | có | không |
| Gửi hoàn tiền | — | của mình |
| Duyệt hoàn tiền, chốt, chuyển | có | không |
| Đặt dạy thay, lý do nghỉ | có | Quản lí, Lễ tân (như cho lớp nghỉ) |

Nhân viên = hồ sơ trong `official_teachers` gắn với tài khoản không phải Admin. Tài khoản chưa có hồ sơ (vd Lễ tân hiện tại) được tạo hồ sơ khi Admin nhập thông tin lương.

## Mức lương
- **Theo giờ:** nhập tiền/giờ. Lương = tổng giờ dạy × tiền/giờ.
- **Lương cứng:** nhập lương cứng + tiền/giờ. Lương = lương cứng
  + (giờ dạy thay người khác + giờ dạy bù + giờ học kèm) × tiền/giờ
  − (giờ người khác dạy thay mình + giờ lớp mình nghỉ vì "Giáo viên nghỉ") × tiền/giờ.
  Giờ lớp thường của chính mình nằm trong lương cứng.
- Đổi mức: chọn "từ tháng này" hoặc "từ tháng sau" → lưu lịch sử theo tháng (`effective_month`). Tháng đã chốt giữ số đã chốt.

## Giờ dạy
- Tính trên mọi buổi trong tháng: lớp thường, dạy bù, học kèm; trừ buổi bị cho nghỉ.
- Mỗi buổi có 2 vai: **GV** (GV lớp, hoặc GV của buổi dạy bù/học kèm) và **TA** (TA của lớp). Cả hai được tính đủ thời lượng buổi (17:00–18:30 = 1,5 giờ).
- **Dạy thay** ghi đè người của một vai cho một buổi: giờ chuyển hẳn từ người nghỉ sang người dạy thay. Người dạy thay có thể là bất kỳ nhân viên nào.
- Lớp nghỉ có lý do: **Giáo viên nghỉ** (trừ tiền giờ người lương cứng của buổi đó, cả GV và TA) hoặc **Trung tâm nghỉ** (không trừ).

## Phạt điểm danh muộn
- Đúng hạn: điểm danh lần đầu trước 00:00 ngày học (giờ VN). Sau đó (Admin/Quản lí điểm danh bù) → phạt số tiền đặt trong **Cài đặt**.
- Buổi có TA: GV và TA mỗi người chịu một nửa; không có TA: GV chịu cả. Dạy thay → người dạy thay chịu.
- Ghi nhận bằng cột mới `first_saved_at` của buổi điểm danh (không đổi khi lưu lại).

## Hoàn tiền mua đồ
Nhân viên nhập số tiền, mục đích, ngày mua, ảnh hóa đơn (kho riêng tư). Admin Duyệt / Từ chối (kèm lý do). Khoản duyệt cộng vào **kỳ lương gần nhất chưa chốt** của người đó tại lúc duyệt.

## Điều chỉnh khác
Admin thêm dòng cộng/trừ kèm ghi chú vào lương tháng của từng người.

## Chốt và chuyển
- Bảng lương tháng (Admin): mỗi người một dòng — loại lương, giờ dạy, ± dạy thay/nghỉ, phạt, hoàn tiền, điều chỉnh, tổng, trạng thái. Đầu trang: thông báo hoàn tiền chờ duyệt.
- **Chốt** bị chặn nếu người đó còn buổi chưa điểm danh trong tháng (liệt kê các buổi). Chốt lưu toàn bộ chi tiết (snapshot) → sửa điểm danh/mức lương sau đó không đổi tháng đã chốt.
- **Chuyển tiền:** hiện ngân hàng, số tài khoản, chủ tài khoản, ảnh QR, số tiền, nội dung "Luong T11 - tên" (bấm để sao chép). Bấm **Đã chuyển** ghi ngày giờ.
- Nhân viên xem "Lương của tôi": giờ dạy từng buổi, các khoản, trạng thái (đang tính / đã chốt / đã chuyển), gửi và theo dõi hoàn tiền.

## Hồ sơ lương và ngân hàng
Trong hộp Thêm/Sửa nhân sự (chỉ Admin thấy) và trong trang Lương: loại lương, lương cứng, tiền/giờ, từ tháng; ngân hàng, số tài khoản, chủ tài khoản, ảnh QR (tải lên thủ công). Người chưa có → thẻ hiện "Chưa có thông tin lương".

## Dữ liệu mới
- `official_staff_pay_rates(teacher_id, pay_type, base_salary, hourly_rate, effective_month)`
- `official_staff_bank(teacher_id, bank_name, account_number, account_name, qr_path)`
- `official_session_substitutions(session_key, role, original_teacher_id, substitute_teacher_id, …)` — duy nhất theo (session_key, role)
- `official_session_cancellations.absence_type` (`teacher` | `center`)
- `official_attendance_sessions.first_saved_at, first_saved_by`
- `official_reimbursements(…, status, payroll_month, receipt_path)`
- `official_payroll_adjustments(teacher_id, month, amount, note)`
- `official_payrolls(teacher_id, month, status, total, snapshot jsonb, closed_at, paid_at)`
- Cài đặt: `late_attendance_penalty`

## Thứ tự làm
1. Dạy thay + lý do nghỉ + `first_saved_at`.
2. Hồ sơ lương/ngân hàng (Admin) + Cài đặt phạt.
3. Tính lương tháng (Admin + nhân viên xem).
4. Hoàn tiền mua đồ.
5. Chốt, chuyển tiền, đã chuyển.

## Cách tiếp cận đã chọn
Tính lương trên server từ dữ liệu buổi học có sẵn (không bắt nhân viên khai giờ); chốt bằng snapshot để tháng đã trả không bao giờ đổi. Phương án khác (khai giờ tay mỗi tháng) bị loại vì trùng việc với điểm danh và dễ sai.

## Quyết định của người viết (có thể sửa)
- TA được tính đủ giờ như GV, cùng tiền/giờ của chính TA.
- Tháng 11: **không** áp phạt điểm danh muộn hồi tố (52/125 buổi tháng 11 được lưu sau 0h, khi chưa có quy định). Phạt áp từ ngày tính năng lên web thật.
- Lễ tân/nhân viên chưa có hồ sơ: tạo hồ sơ khi Admin nhập lương; họ cũng xuất hiện trong danh sách chọn người dạy thay.

## Đã chốt với người dùng
1 tất cả nhân viên trừ Admin · 2 lương cứng: tiền giờ cho dạy thay/nghỉ · 3 phạt điểm danh sau 0h, mức trong Cài đặt, GV và TA chia đôi · 4 dạy thay GV và TA, bất kỳ ai · 5 chỉ Admin duyệt · 6 QR tải lên thủ công trong phần ngân hàng · 7 có điều chỉnh khác · 8 đổi mức từ tháng này / tháng sau · 9 bắt đầu tháng 11 · 10 chỉ xem lương của mình · lớp nghỉ chỉ trừ khi "Giáo viên nghỉ" · chặn chốt khi còn buổi chưa điểm danh · hoàn tiền vào kỳ gần nhất chưa chốt · lương cứng dạy bù/học kèm được cộng tiền giờ.

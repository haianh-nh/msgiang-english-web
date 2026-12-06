# Ms.Giang English – viết lại giao diện sang Next.js/React

Ngày: 2026-12-06 · Nhánh: `redesign/react`

## 1. Mục đích

Web quản lý trung tâm Ms.Giang đang chạy ổn nhưng phần giao diện là JS thuần (~10.000 dòng trong `public/v15`,
riêng `app.js` ~5.000 dòng), render bằng chuỗi HTML, tự viết router/cache/realtime. Sửa một chỗ hay vỡ chỗ khác
(lịch sử 40+ bản vá "Phase 8D4.x"). Chủ dự án (Hải Anh) muốn sửa chuyên sâu: lỗi hiển thị, lỗi logic, cấu trúc code,
với **Tổng quan là trang chủ** và mỗi mục là **một trang con có đường dẫn riêng**, chạy thử trên trang thử với
toàn bộ dữ liệu hiện tại trước khi thay bản chính.

## 2. Mục tiêu / Không làm / Không được xảy ra

**Mục tiêu**
- Toàn bộ giao diện viết lại bằng Next.js App Router + React + TypeScript, mỗi mục một route.
- Giữ đủ chức năng hiện có cho 5 vai trò: admin, manager (quản lí), receptionist (lễ tân), teacher, ta.
- Rà soát và sửa lỗi hiển thị (mobile, bảng tràn, CSS chồng chéo) và lỗi logic phát hiện được trong lúc chuyển.
- Chạy song song: bản cũ vẫn phục vụ người dùng thật đến khi Hải Anh duyệt chuyển.

**Không làm (đợt này)**
- Không đổi cơ sở dữ liệu hàng loạt; chỉ sửa schema khi một lỗi logic cần (mỗi thay đổi có migration riêng, được báo trước).
- Không viết lại API trừ chỗ có lỗi; 40 route trong `app/api` giữ nguyên hợp đồng.
- Không đổi nhận diện thương hiệu (màu đỏ #d91633, logo), chỉ làm gọn và đồng nhất.

**Không được xảy ra**
- Mất hoặc sai dữ liệu thật (điểm danh, học phí, học bù).
- Lộ dữ liệu học phí cho lễ tân/giáo viên/TA (quy tắc `canTuition` hiện có phải giữ ở cả API và giao diện).
- Bản chính bị gián đoạn trong lúc làm.

## 3. Ràng buộc

- Next 16.2, React 19.2, Supabase (project "Ms. Giang English", tự quản lý đăng nhập qua `official_users` +
  cookie `msg_official_session`, không dùng Supabase Auth). Deploy Vercel, có Preview theo nhánh.
- Môi trường làm việc của Claude không gọi được Supabase/Vercel trực tiếp: kiểm tra chạy thật diễn ra trên
  link Preview của Vercel (qua trình duyệt của Hải Anh), kiểm tra tại chỗ gồm typecheck, build, test thành phần
  với dữ liệu mẫu.
- Người dùng chủ yếu trên điện thoại (giáo viên điểm danh) và máy tính (quản lí, lễ tân).

## 4. Các cách đã cân nhắc

| Cách | Ưu | Nhược | Kết luận |
|---|---|---|---|
| A. Tái cấu trúc tại chỗ (giữ JS thuần, tách module) | Ít rủi ro | Vẫn render chuỗi HTML, khó bảo trì | Không chọn |
| B. **Viết lại sang React, từng trang một, chạy song song** | Sạch, mỗi trang thử được ngay, bản cũ là lưới an toàn | Khối lượng lớn | **Hải Anh chọn** |
| C. Viết lại toàn bộ rồi mới thử | Một lần chuyển | Rủi ro dồn cuối, lâu mới thấy kết quả | Không chọn |

Môi trường thử: **bản sao dữ liệu** sang một project Supabase riêng (`msgiang-test`) dùng chỗ trống có được sau khi
tạm dừng "CAT A TEST NOIBO"; Vercel Preview của nhánh `redesign/react` trỏ vào bản sao đó.

## 5. Thiết kế

### 5.1 Đường dẫn
| Đường dẫn | Trang | Ai thấy |
|---|---|---|
| `/login` | Đăng nhập | mọi người |
| `/doi-mat-khau` | Bắt buộc đổi mật khẩu | người có `mustChangePassword` |
| `/` | **Tổng quan** (trang chủ) | tất cả |
| `/lop-hoc` | Lớp học | admin, manager, lễ tân |
| `/lich-day` | Lịch dạy + Điểm danh | tất cả |
| `/hoc-bu` | Học bù | tất cả |
| `/thu-vien` | Thư viện bài tập | tất cả |
| `/danh-gia` | Đánh giá học sinh | tất cả |
| `/giao-vien` | Giáo viên/TA/Quản lí | admin, manager, lễ tân |
| `/hoc-phi` | Học phí | admin, manager |
| `/cai-dat` | Cài đặt / Tài khoản | admin, manager, lễ tân |

Quyền giống hệt `navItems()` hiện tại. Middleware chặn trang theo vai trò (đọc phiên qua `/api/auth/me`);
API vẫn tự kiểm tra quyền như cũ. Bản cũ vẫn ở `/index-v15.html` cho đến khi chuyển hẳn.

### 5.2 Cấu trúc mã
```
app/(auth)/login, app/(auth)/doi-mat-khau
app/(app)/layout.tsx        – khung: sidebar (desktop), thanh dưới (mobile), topbar
app/(app)/page.tsx          – Tổng quan
app/(app)/<muc>/page.tsx    – từng trang
components/ui/              – Button, Modal, Table, Tabs, Toast, EmptyState, Skeleton…
features/<muc>/             – component + hook riêng từng mục
lib/client/api.ts           – fetch có kiểu tới /api/*, xử lý 401 → /login
lib/client/session.tsx      – user hiện tại, vai trò, hàm can(…)
lib/client/realtime.tsx     – một kênh Supabase realtime dùng chung (thay realtime-bootstrap)
```
Dữ liệu lấy bằng SWR (cache + tự làm mới khi quay lại tab, thay "smart-warmup"); thao tác ghi gọi API rồi
`mutate` lại khoá liên quan. Kiểu dữ liệu TypeScript sinh từ schema Supabase.

### 5.3 Giao diện
CSS Modules + biến màu chung (port từ `app.css`, bỏ phần chồng chéo). Bố cục responsive một nguồn: ≥1024px
sidebar; <1024px thanh điều hướng dưới. Bảng lớn trên mobile chuyển sang dạng thẻ. Không thêm thư viện UI lớn.

### 5.4 Thứ tự làm (mỗi bước đẩy lên Preview để Hải Anh thử)
0. Hạ tầng thử: tạo `msgiang-test`, chép schema + dữ liệu + 13 file thư viện; Hải Anh đặt 3 biến môi trường
   Preview trên Vercel.
1. Khung app + đăng nhập/đổi mật khẩu + **Tổng quan**.
2. Lịch dạy + Điểm danh (dùng hằng ngày, rủi ro cao nhất).
3. Học bù (gồm lỗi buổi bù bị kẹt `scheduled`).
4. Lớp học (+ chuyển lớp, nhập lớp).
5. Học phí.
6. Đánh giá học sinh (+ xuất ảnh báo cáo).
7. Thư viện bài tập (xem trước PDF/DOCX, tải lên).
8. Giáo viên, Cài đặt/Tài khoản.
9. Chuyển hẳn: `/` dùng bản mới, bản cũ giữ tại `/index-v15.html` thêm 2 tuần rồi xoá; dọn 40+ file DEPLOY/PHASE.

### 5.5 Rà soát lỗi
Mỗi trang trước khi port: đọc code cũ + API, liệt kê lỗi hiển thị/logic vào `docs/audit/<muc>.md`,
phân loại (sửa trong bản mới / cần đổi API / cần hỏi Hải Anh). Lỗi đổi hành vi nghiệp vụ phải hỏi trước.

### 5.6 Kiểm tra
- Mỗi bước: `tsc`, `next build`, test thành phần với dữ liệu mẫu, kiểm tra quyền theo 5 vai trò.
- Trên Preview: đi hết luồng chính của trang bằng tài khoản thật trên bản sao dữ liệu, chụp màn hình mobile + desktop.

## 6. Việc để người làm tự quyết
Tên component, cách chia file trong `features/`, chi tiết skeleton/loading, thứ tự sửa lỗi nhỏ trong từng trang.

## 7. Quyết định Claude tự đưa ra (Hải Anh có thể đổi)
- Đường dẫn tiếng Việt không dấu (`/lop-hoc`…), Tổng quan ở `/`.
- SWR cho dữ liệu, CSS Modules cho giao diện, không thêm UI framework.
- Thứ tự trang như 5.4 (ưu tiên điểm danh/học bù vì dùng hằng ngày).

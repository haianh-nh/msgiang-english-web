import { NextRequest, NextResponse } from "next/server";
import { getSettings, setSetting } from "@/lib/settings";
import { requireAdmin, requireUser, sanitizeSettingsForUser } from "@/lib/auth";
import { VN_BANKS } from "@/lib/vietqr";

export async function GET() {
  const { user, response } = await requireUser();
  if (response) return response;
  return NextResponse.json({ ok: true, settings: sanitizeSettingsForUser(await getSettings(), user) });
}

export async function POST(req: NextRequest) {
  const { user, response } = await requireAdmin();
  if (response) return response;

  const body = await req.json().catch(() => ({}));
  const key = String(body.key || "");
  const value = String(body.value ?? "");

  if (key === "tuition_per_session" && Number(value) < 0) {
    return NextResponse.json({ error: "Đơn giá không hợp lệ" }, { status: 400 });
  }
  if (key === "session_capacity" && (Number(value) < 1 || Number(value) > 100)) {
    return NextResponse.json({ error: "Giới hạn sĩ số không hợp lệ" }, { status: 400 });
  }

  if (key === "late_attendance_penalty" && (!Number.isInteger(Number(value)) || Number(value) < 0)) {
    return NextResponse.json({ error: "Tiền phạt không hợp lệ" }, { status: 400 });
  }
  if (key === "late_penalty_from" && !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return NextResponse.json({ error: "Ngày bắt đầu phạt không hợp lệ" }, { status: 400 });
  }

  if (key === "tuition_bank_bin" && !VN_BANKS.some((b) => b.bin === value)) {
    return NextResponse.json({ error: "Chọn ngân hàng trong danh sách" }, { status: 400 });
  }
  if (key === "tuition_bank_account" && !/^\d{4,19}$/.test(value)) {
    return NextResponse.json({ error: "Số tài khoản chỉ gồm 4–19 chữ số" }, { status: 400 });
  }
  if (key === "tuition_bank_holder" && !/^[A-Z][A-Z ]{1,49}$/.test(value)) {
    return NextResponse.json({ error: "Tên chủ tài khoản viết hoa, không dấu, như trên thẻ ngân hàng" }, { status: 400 });
  }

  try {
    await setSetting(key, value, user.id);
    return NextResponse.json({ ok: true, settings: await getSettings() });
  } catch (e: any) {
    return NextResponse.json({ error: e.message || "Không thể cập nhật cài đặt" }, { status: 400 });
  }
}

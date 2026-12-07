import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { STAFF_BUCKET } from "@/lib/server/staff-pay";
import { ownCardId } from "@/lib/server/reimbursements";

/** Signed upload for a receipt photo of the caller's own reimbursement (≤ 4 MB image). */
export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  const teacherId = await ownCardId(user.id);
  if (!teacherId) return NextResponse.json({ error: "Tài khoản chưa có hồ sơ lương. Hãy báo Admin." }, { status: 400 });
  const body = await req.json().catch(() => ({}));
  const ext = String(body.ext || "").toLowerCase();
  if (!["png", "jpg", "jpeg", "webp", "heic"].includes(ext)) return NextResponse.json({ error: "Ảnh hóa đơn phải là PNG, JPG, WEBP hoặc HEIC" }, { status: 400 });
  if (Number(body.size) > 4 * 1024 * 1024) return NextResponse.json({ error: "Ảnh hóa đơn tối đa 4 MB" }, { status: 400 });
  const path = `receipts/${teacherId}/${Date.now()}.${ext}`;
  const { data, error } = await supabaseAdmin().storage.from(STAFF_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: error?.message || "Không tạo được link tải ảnh" }, { status: 500 });
  return NextResponse.json({ ok: true, path, uploadUrl: data.signedUrl });
}

import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { STAFF_BUCKET } from "@/lib/server/staff-pay";

/** Admin only: a signed URL to upload a bank QR image (≤ 4 MB, png/jpg/webp). */
export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!(Array.isArray(user.roles) && user.roles.includes("admin"))) return NextResponse.json({ error: "Chỉ Admin" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const teacherId = String(body.teacherId || "");
  const ext = String(body.ext || "").toLowerCase();
  if (!teacherId || !["png", "jpg", "jpeg", "webp"].includes(ext)) return NextResponse.json({ error: "Ảnh QR phải là PNG, JPG hoặc WEBP" }, { status: 400 });
  if (Number(body.size) > 4 * 1024 * 1024) return NextResponse.json({ error: "Ảnh QR tối đa 4 MB" }, { status: 400 });
  const path = `qr/${teacherId}/${Date.now()}.${ext}`;
  const { data, error } = await supabaseAdmin().storage.from(STAFF_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: error?.message || "Không tạo được link tải ảnh" }, { status: 500 });
  return NextResponse.json({ ok: true, path, uploadUrl: data.signedUrl });
}

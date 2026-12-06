import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";
import { canUseLibrary, fileProblem, kindOf, LIBRARY_BUCKET, safeFileName } from "@/lib/server/library";

/**
 * Step 1 of an upload: a one-time URL to put the file straight into storage.
 * Sending the file through a Vercel function is capped at ~4.5MB, so large PDFs
 * and audio could never be uploaded before.
 */
export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canUseLibrary(user)) return NextResponse.json({ error: "Không có quyền thêm tài liệu" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const fileName = String(body.fileName || "");
  const fileSize = Number(body.fileSize || 0);
  const mimeType = String(body.mimeType || "");
  const problem = fileProblem(fileName, fileSize, mimeType);
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const path = `uploads/${kindOf(fileName, mimeType)}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeFileName(fileName)}`;
  const { data, error } = await supabaseAdmin().storage.from(LIBRARY_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return NextResponse.json({ error: error?.message || "Không tạo được đường dẫn tải lên" }, { status: 500 });
  return NextResponse.json({ ok: true, path, signedUrl: data.signedUrl });
}

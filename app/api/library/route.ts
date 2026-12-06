import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";

const BUCKET = "official-exercise-library";
const MAX_FILE_SIZE = 50 * 1024 * 1024;

const SKILLS = new Set(["Listening", "Speaking", "Reading", "Writing", "Vocabulary", "Grammar", "Other"]);
const WORD_MIMES = new Set([
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const PDF_MIMES = new Set(["application/pdf"]);

function rolesOf(user: any) {
  return Array.isArray(user?.roles) ? user.roles : [];
}

function canUseLibrary(user: any) {
  const roles = rolesOf(user);
  return roles.includes("admin") || roles.includes("manager") || roles.includes("receptionist") || roles.includes("teacher") || roles.includes("ta");
}

function isWordFile(file?: File) {
  const mime = file?.type || "";
  const name = file?.name || "";
  return WORD_MIMES.has(mime) || /\.(doc|docx)$/i.test(name);
}

function isPdfFile(file?: File) {
  const mime = file?.type || "";
  const name = file?.name || "";
  return PDF_MIMES.has(mime) || /\.pdf$/i.test(name);
}

function normalizeType(value: any, file?: File) {
  const raw = String(value || "").toLowerCase();
  // Luôn ưu tiên định dạng thật của file để tránh lưu PDF nhầm vào tab Word.
  if (isPdfFile(file)) return "pdf";
  if (isWordFile(file)) return "word";
  if ((file?.type || "").startsWith("audio/") || /\.(mp3|wav|m4a|aac)$/i.test(file?.name || "")) return "audio";
  if (raw === "word" || raw === "pdf" || raw === "audio") return raw;
  return "word";
}

function validateFile(type: string, file: File) {
  if (!file || file.size <= 0) return "Chọn file Word, PDF hoặc Audio";
  if (file.size > MAX_FILE_SIZE) return "File quá lớn, tối đa 50MB";
  const mime = file.type || "";
  const name = file.name || "";
  if (type === "word" && !WORD_MIMES.has(mime) && !/\.(doc|docx)$/i.test(name)) {
    return "Tài liệu Word phải là file .doc hoặc .docx";
  }
  if (type === "pdf" && !PDF_MIMES.has(mime) && !/\.pdf$/i.test(name)) {
    return "Tài liệu PDF phải là file .pdf";
  }
  if (type === "audio" && !mime.startsWith("audio/") && !/\.(mp3|wav|m4a|aac)$/i.test(name)) {
    return "Audio phải là file .mp3, .wav, .m4a hoặc .aac";
  }
  return "";
}

function safeFileName(name: string) {
  const cleaned = String(name || "file")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return cleaned || "file";
}

function fileExtension(name = "") {
  const m = String(name || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : "";
}

function clientType(row: any) {
  const name = String(row?.file_name || "");
  const mime = String(row?.mime_type || "");
  const ext = fileExtension(name);
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (["doc", "docx"].includes(ext) || WORD_MIMES.has(mime)) return "word";
  if (["mp3", "wav", "m4a", "aac"].includes(ext) || mime.startsWith("audio/")) return "audio";
  return ["word", "pdf", "audio"].includes(row?.type) ? row.type : "word";
}

function toClientRow(row: any) {
  const ext = fileExtension(row.file_name || "");
  return {
    id: row.id,
    type: clientType(row),
    extension: ext,
    title: row.title,
    level: row.level || "All",
    skill: row.skill || "",
    unit: row.unit || "",
    fileName: row.file_name,
    mimeType: row.mime_type || "",
    fileSize: Number(row.file_size || 0),
    bucket: row.storage_bucket,
    storagePath: row.storage_path,
    // Files are served through /api/library/[id]/file (login required), never by public link.
    publicUrl: "",
    url: `/api/library/${row.id}/file`,
    uploadedBy: row.uploader_name || "Unknown",
    uploadedById: row.uploaded_by || "",
    uploadedAt: row.created_at,
    createdAt: row.created_at,
  };
}

export async function GET() {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canUseLibrary(user)) return NextResponse.json({ error: "Không có quyền xem thư viện" }, { status: 403 });

  const { data, error } = await supabaseAdmin()
    .from("official_exercise_library")
    .select("id, type, title, level, skill, unit, file_name, mime_type, file_size, storage_bucket, storage_path, public_url, uploaded_by, uploader_name, created_at")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, items: (data || []).map(toClientRow) });
}

export async function POST(req: NextRequest) {
  const { user, response } = await requireUser();
  if (response) return response;
  if (!canUseLibrary(user)) return NextResponse.json({ error: "Không có quyền thêm tài liệu" }, { status: 403 });

  // Step 2 of a direct upload: the file is already in storage, save its details.
  if ((req.headers.get("content-type") || "").includes("application/json")) return saveUploaded(req, user);

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Chưa chọn file" }, { status: 400 });
  }

  const type = normalizeType(form.get("type"), file);
  const fileError = validateFile(type, file);
  if (fileError) return NextResponse.json({ error: fileError }, { status: 400 });

  const title = String(form.get("title") || "").trim();
  const level = String(form.get("level") || "All").trim() || "All";
  let skill = String(form.get("skill") || "").trim();
  const unit = String(form.get("unit") || "").trim();

  if (!title) return NextResponse.json({ error: "Nhập tên tài liệu" }, { status: 400 });
  if (!SKILLS.has(skill)) skill = skill || "Other";

  const extName = safeFileName(file.name);
  const time = Date.now();
  const storagePath = `${type}/${level}/${time}-${extName}`;

  const supabase = supabaseAdmin();
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const fallbackContentType = type === "word"
    ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    : type === "pdf"
      ? "application/pdf"
      : "audio/mpeg";

  const { error: uploadError } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, buffer, {
      contentType: file.type || fallbackContentType,
      upsert: false,
    });

  if (uploadError) return NextResponse.json({ error: uploadError.message }, { status: 500 });

  const publicUrl = "";

  const { data, error } = await supabase
    .from("official_exercise_library")
    .insert({
      type,
      title,
      level,
      skill,
      unit,
      file_name: file.name,
      mime_type: file.type || "",
      file_size: file.size,
      storage_bucket: BUCKET,
      storage_path: storagePath,
      public_url: publicUrl,
      uploaded_by: user.id,
      uploader_name: user.name || user.phone || "Unknown",
    })
    .select("*")
    .single();

  if (error) {
    await supabase.storage.from(BUCKET).remove([storagePath]);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, item: toClientRow(data) });
}

async function saveUploaded(req: NextRequest, user: any) {
  const body = await req.json().catch(() => ({}));
  const path = String(body.path || "");
  const title = String(body.title || "").trim().slice(0, 200);
  const level = String(body.level || "All").trim().slice(0, 60) || "All";
  let skill = String(body.skill || "").trim();
  const unit = String(body.unit || "").trim().slice(0, 120);
  const fileName = String(body.fileName || "").slice(0, 255);
  if (!title) return NextResponse.json({ error: "Nhập tên tài liệu" }, { status: 400 });
  if (!SKILLS.has(skill)) skill = "Other";
  // Only paths handed out by /api/library/upload-url are accepted.
  if (!/^uploads\/(word|pdf|audio)\/[\w.-]+$/.test(path)) return NextResponse.json({ error: "Đường dẫn file không hợp lệ" }, { status: 400 });

  const supabase = supabaseAdmin();
  const folder = path.slice(0, path.lastIndexOf("/"));
  const name = path.slice(path.lastIndexOf("/") + 1);
  const { data: listed, error: listError } = await supabase.storage.from(BUCKET).list(folder, { search: name, limit: 5 });
  const obj = (listed || []).find((o: any) => o.name === name);
  if (listError || !obj) return NextResponse.json({ error: "Chưa thấy file đã tải lên, thử lại." }, { status: 400 });
  const size = Number(obj.metadata?.size || 0);
  const mime = String(obj.metadata?.mimetype || body.mimeType || "");
  const type = normalizeType(null, { name: fileName, type: mime } as any);
  if (size > MAX_FILE_SIZE) {
    await supabase.storage.from(BUCKET).remove([path]);
    return NextResponse.json({ error: "File quá lớn, tối đa 50MB" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("official_exercise_library")
    .insert({
      type, title, level, skill, unit, file_name: fileName || name, mime_type: mime, file_size: size,
      storage_bucket: BUCKET, storage_path: path, public_url: "", uploaded_by: user.id, uploader_name: user.name || user.phone || "Unknown",
    })
    .select("*")
    .single();
  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, item: toClientRow(data) });
}

import "server-only";

export const LIBRARY_BUCKET = "official-exercise-library";
export const MAX_LIBRARY_FILE = 50 * 1024 * 1024;
export const LIBRARY_SKILLS = ["Listening", "Speaking", "Reading", "Writing", "Vocabulary", "Grammar", "Other"];

const WORD_MIMES = new Set(["application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"]);

export function canUseLibrary(user: any) {
  const roles: string[] = Array.isArray(user?.roles) ? user.roles : [];
  return ["admin", "manager", "receptionist", "teacher", "ta"].some((r) => roles.includes(r));
}

export const extensionOf = (name = "") => String(name || "").toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || "";

/** File kind from the real name/mime; null when the file is not allowed. */
export function kindOf(name: string, mime = ""): "word" | "pdf" | "audio" | null {
  const ext = extensionOf(name);
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (ext === "doc" || ext === "docx" || WORD_MIMES.has(mime)) return "word";
  if (["mp3", "wav", "m4a", "aac"].includes(ext) || mime.startsWith("audio/")) return "audio";
  return null;
}

export function inferredMime(name = "", stored = "") {
  if (stored) return stored;
  const ext = extensionOf(name);
  return ({
    pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", doc: "application/msword",
    mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", aac: "audio/aac",
  } as Record<string, string>)[ext] || "application/octet-stream";
}

export function safeFileName(name: string) {
  const cleaned = String(name || "file").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D")
    .replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return cleaned || "file";
}

/** Checks for a new file; returns an error message or "". */
export function fileProblem(name: string, size: number, mime = "") {
  if (!name || !(size > 0)) return "Chọn file Word, PDF hoặc Audio";
  if (size > MAX_LIBRARY_FILE) return "File quá lớn, tối đa 50MB";
  if (!kindOf(name, mime)) return "Chỉ nhận file Word (.doc, .docx), PDF hoặc Audio (.mp3, .wav, .m4a, .aac)";
  return "";
}

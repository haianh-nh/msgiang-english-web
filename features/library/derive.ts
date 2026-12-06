import { matches } from "@/features/makeup/derive";

export type LibraryItem = {
  id: string; type: "word" | "pdf" | "audio"; extension?: string; title: string; level?: string; skill?: string; unit?: string;
  fileName: string; mimeType?: string; fileSize?: number; uploadedBy?: string; uploadedById?: string; createdAt?: string;
};
export type Kind = LibraryItem["type"];
export const KINDS: [Kind, string][] = [["word", "Word"], ["pdf", "PDF"], ["audio", "Audio"]];
export const SKILL_LABELS: Record<string, string> = {
  Listening: "Nghe", Speaking: "Nói", Reading: "Đọc", Writing: "Viết", Vocabulary: "Từ vựng", Grammar: "Ngữ pháp", Other: "Khác",
};
export const ACCEPT = ".doc,.docx,.pdf,.mp3,.wav,.m4a,.aac";
export const MAX_FILE = 50 * 1024 * 1024;

export function kindOfFile(name: string, mime = ""): Kind | null {
  const ext = name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || "";
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (ext === "doc" || ext === "docx" || mime.includes("word")) return "word";
  if (["mp3", "wav", "m4a", "aac"].includes(ext) || mime.startsWith("audio/")) return "audio";
  return null;
}
export const titleFromFile = (name: string) => name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ").trim();
export function sizeLabel(bytes = 0) {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}
export const counts = (items: LibraryItem[]) => Object.fromEntries(KINDS.map(([k]) => [k, items.filter((i) => i.type === k).length])) as Record<Kind, number>;

export type Filters = { q: string; level: string; skill: string; unit: string };
export function filterItems(items: LibraryItem[], kind: Kind, f: Filters) {
  return items.filter((i) => i.type === kind
    && (!f.level || (i.level || "All") === f.level)
    && (!f.skill || (i.skill || "") === f.skill)
    && (!f.unit || (i.unit || "") === f.unit)
    && matches(f.q, i.title, i.fileName, i.unit, i.level, i.uploadedBy, SKILL_LABELS[i.skill || ""]));
}
/** Distinct values for a filter, within the selected kind. */
export function valuesOf(items: LibraryItem[], kind: Kind, key: "level" | "skill" | "unit") {
  return [...new Set(items.filter((i) => i.type === kind).map((i) => (key === "level" ? i.level || "All" : i[key] || "")).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
}

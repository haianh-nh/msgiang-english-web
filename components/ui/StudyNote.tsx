import s from "./study-note.module.css";

/** "Tình trạng học" shown under a student's name, so teachers see it at a glance. Nothing when empty. */
export function StudyNote({ text, compact }: { text?: string | null; compact?: boolean }) {
  const t = String(text || "").trim();
  if (!t) return null;
  return <span className={s.note} data-compact={compact || undefined} title={`Tình trạng học: ${t}`} aria-label={`Tình trạng học: ${t}`}>{t}</span>;
}

"use client";

import { useState } from "react";
import { StudyNote } from "@/components/ui/StudyNote";
import { apiPatch } from "@/lib/client/api";
import { useAction } from "@/lib/client/use-action";
import { STUDY_NOTE_MAX } from "@/lib/study-note";
import s from "./study-note-editor.module.css";

export const saveStudyNote = (studentId: string, text: string) =>
  apiPatch(`/api/students/${encodeURIComponent(studentId)}/study-note`, { studyNote: text.trim() });

/** The Tình trạng học badge with an in-place editor (teachers / TAs of the class and managers). */
export function StudyNoteEditor({ studentId, studentName, value, onSaved }: { studentId: string; studentName: string; value?: string; onSaved: (text: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value || "");
  const act = useAction();
  const save = async () => {
    const ok = await act.run(() => saveStudyNote(studentId, text), "Không lưu được tình trạng học.");
    if (ok) { setEditing(false); onSaved(text.trim()); }
  };
  if (!editing) {
    return (
      <span className={s.line}>
        <StudyNote text={value} />
        <button type="button" className={s.edit} onClick={() => { setText(value || ""); setEditing(true); }} aria-label={`Sửa tình trạng học của ${studentName}`}>
          {value ? "Sửa" : "+ Tình trạng học"}
        </button>
      </span>
    );
  }
  return (
    <span className={s.form}>
      <input autoFocus value={text} maxLength={STUDY_NOTE_MAX} placeholder="VD: Học tốt, yếu phần đọc" aria-label={`Tình trạng học của ${studentName}`}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } if (e.key === "Escape") setEditing(false); }} />
      <button type="button" className={s.ok} onClick={save} disabled={act.busy}>{act.busy ? "…" : "Lưu"}</button>
      <button type="button" className={s.cancel} onClick={() => setEditing(false)} disabled={act.busy}>Hủy</button>
      {act.error && <small className={s.error} role="alert">{act.error}</small>}
    </span>
  );
}

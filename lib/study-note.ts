/** "Tình trạng học": a short note per student that teachers see next to the name. */
export const STUDY_NOTE_MAX = 80;
export const cleanStudyNote = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

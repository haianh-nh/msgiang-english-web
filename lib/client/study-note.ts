import { apiPatch } from "./api";

/** Save a student's "Tình trạng học" (empty clears it). */
export const saveStudyNote = (studentId: string, text: string) =>
  apiPatch(`/api/students/${encodeURIComponent(studentId)}/study-note`, { studyNote: text.trim() });

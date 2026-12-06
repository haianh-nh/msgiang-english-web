// Evaluation rules, ported from public/v15/modules/evaluation.js, with the old
// misleading defaults removed (a student nobody evaluated used to show 3.0/5).
import { isEnded, isTutoringClass, sortByGrade, type ClassRow } from "@/features/classes/derive";

export const SKILLS = [
  ["Listening", "Nghe"], ["Speaking", "Nói"], ["Reading", "Đọc"], ["Writing", "Viết"],
  ["Vocabulary", "Từ vựng"], ["Participation", "Tham gia"], ["Homework", "Bài tập"],
] as const;
export type SkillKey = (typeof SKILLS)[number][0];
export type Scores = Record<SkillKey, number>;
export const TEXT_FIELDS = [
  ["comment", "Tổng quan"], ["strengths", "Điểm mạnh"], ["improvements", "Cần cải thiện"], ["suggestion", "Gợi ý phụ huynh"],
] as const;
export type TextKey = (typeof TEXT_FIELDS)[number][0];

export type Evaluation = {
  id?: string; studentId: string; classId?: string; monthKey: string; scores: Partial<Scores>; status: "draft" | "published";
  comment: string; strengths: string; improvements: string; suggestion: string; updatedAt?: string; publishedAt?: string;
};

export const defaultScores = (): Scores => Object.fromEntries(SKILLS.map(([k]) => [k, 3])) as Scores;
export function fullScores(s?: Partial<Scores>): Scores {
  const d = defaultScores();
  for (const [k] of SKILLS) {
    const n = Math.round(Number(s?.[k] ?? 3));
    d[k] = Math.max(1, Math.min(5, Number.isFinite(n) ? n : 3));
  }
  return d;
}
export const average = (s?: Partial<Scores>) => {
  const f = fullScores(s);
  return SKILLS.reduce((n, [k]) => n + f[k], 0) / SKILLS.length;
};
export const blankEvaluation = (studentId: string, monthKey: string, classId?: string): Evaluation => ({
  studentId, classId, monthKey, scores: defaultScores(), status: "draft", comment: "", strengths: "", improvements: "", suggestion: "",
});

/** Classes that ran in the month (ended classes stay visible for the months they ran), by grade. */
export function classesForMonth(classes: ClassRow[], monthKey: string) {
  const start = `${monthKey}-01`;
  return sortByGrade(classes.filter((c) => {
    if (isTutoringClass(c)) return false;
    if ((c.startDate || "2026-06-01") > `${monthKey}-31`) return false;
    if (isEnded(c) && c.endDate && c.endDate < start) return false;
    return (c.students || []).length > 0;
  }));
}

export function classStats(students: { id: string }[], byStudent: Map<string, Evaluation>) {
  const evals = students.map((st) => byStudent.get(st.id)).filter(Boolean) as Evaluation[];
  return {
    total: students.length,
    evaluated: evals.length,
    published: evals.filter((e) => e.status === "published").length,
    // Average over students who were actually evaluated (the old screen counted the others as 3/5).
    avg: evals.length ? evals.reduce((n, e) => n + average(e.scores), 0) / evals.length : 0,
  };
}

export const canPublish = (e: Pick<Evaluation, "comment">) => e.comment.trim().length > 0;

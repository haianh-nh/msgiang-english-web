import { describe, expect, it } from "vitest";
import { average, canPublish, classesForMonth, classStats, fullScores } from "@/features/evaluation/derive";
import { wrapLines } from "@/features/evaluation/image";

describe("evaluation derive", () => {
  it("scores are clamped 1–5 and averaged over the seven skills", () => {
    expect(fullScores({ Listening: 9, Speaking: 0 } as any)).toMatchObject({ Listening: 5, Speaking: 1, Reading: 3 });
    expect(average({ Listening: 5, Speaking: 5, Reading: 5, Writing: 5, Vocabulary: 5, Participation: 5, Homework: 5 })).toBe(5);
  });
  it("class stats average only students who were evaluated", () => {
    const by = new Map([["a", { scores: { Listening: 5, Speaking: 5, Reading: 5, Writing: 5, Vocabulary: 5, Participation: 5, Homework: 5 }, status: "published" } as any]]);
    expect(classStats([{ id: "a" }, { id: "b" }], by)).toEqual({ total: 2, evaluated: 1, published: 1, avg: 5 });
    expect(classStats([{ id: "b" }], by).avg).toBe(0);
  });
  it("classes shown for a month: ran that month, has students, no tutoring helpers", () => {
    const rows = classesForMonth([
      { id: "1", name: "G3.2", students: [{ id: "x", name: "x" }] },
      { id: "2", name: "G3.1", status: "ended", endDate: "2026-10-30", students: [{ id: "y", name: "y" }] },
      { id: "3", name: "G4.1", startDate: "2027-01-05", students: [{ id: "z", name: "z" }] },
      { id: "4", name: "Kèm", note: "__tutoring_session__", students: [{ id: "k", name: "k" }] },
      { id: "5", name: "G5.1", students: [] },
    ] as any, "2026-12");
    expect(rows.map((c) => c.name)).toEqual(["G3.2"]);
    expect(classesForMonth([{ id: "2", name: "G3.1", status: "ended", endDate: "2026-10-30", students: [{ id: "y", name: "y" }] }] as any, "2026-10").length).toBe(1);
  });
  it("publishing needs an overview comment", () => {
    expect(canPublish({ comment: "  " })).toBe(false);
    expect(canPublish({ comment: "Tốt" })).toBe(true);
  });
  it("long comments end with an ellipsis instead of being cut silently", () => {
    const measure = (s: string) => s.length;
    expect(wrapLines(measure, "một hai ba bốn năm sáu", 8, 2)).toEqual(["một hai", "ba bốn…"]);
    expect(wrapLines(measure, "ngắn", 8, 2)).toEqual(["ngắn"]);
  });
});

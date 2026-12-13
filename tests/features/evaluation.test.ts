import { describe, expect, it, vi } from "vitest";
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

describe("evaluation image fitting", async () => {
  const { fitComments, commentBlocks, levelOf, BODY_SIZES } = await import("@/features/evaluation/image");
  const measure = (t: string, px: number) => t.length * px * 0.5; // monospace-ish
  const words = (n: number) => Array.from({ length: n }, (_, i) => `từ${i}`).join(" ");

  it("keeps the largest size for short comments", () => {
    const r = fitComments(measure, [{ title: "Tổng quan", text: "Con ngoan." }], 900, 600);
    expect(r.size).toBe(BODY_SIZES[0]);
    expect(r.cut).toBe(false);
  });
  it("shrinks the font before cutting anything", () => {
    const r = fitComments(measure, [{ title: "A", text: words(300) }], 900, 1000);
    expect(r.size).toBeLessThan(BODY_SIZES[0]);
    expect(r.cut).toBe(false);
    expect(r.height).toBeLessThanOrEqual(1000);
  });
  it("only cuts at the smallest size, keeps every block visible and inside the space", () => {
    const blocks = ["A", "B", "C", "D"].map((title, i) => ({ title, text: words(i === 0 ? 900 : 60) }));
    const r = fitComments(measure, blocks, 900, 700);
    expect(r.cut).toBe(true);
    expect(r.size).toBe(BODY_SIZES[BODY_SIZES.length - 1]);
    expect(r.height).toBeLessThanOrEqual(700);
    expect(r.blocks.every((b) => b.lines.length >= 2)).toBe(true);
    expect(r.blocks[0].lines.at(-1)!.endsWith("…")).toBe(true);
    expect(r.blocks[0].lines.length).toBeGreaterThan(r.blocks[1].lines.length);
  });
  it("skips empty comments; all empty shows one placeholder", () => {
    const base = { studentId: "s", monthKey: "2026-12", status: "draft" as const, scores: {}, comment: "Tốt", strengths: "", improvements: " ", suggestion: "Đọc thêm" };
    expect(commentBlocks(base).map((b) => b.title)).toEqual(["Tổng quan", "Gợi ý phụ huynh"]);
    expect(commentBlocks({ ...base, comment: "", suggestion: "" })).toHaveLength(1);
  });
  it("level words", () => {
    expect([1, 2, 3, 4, 5].map(levelOf)).toEqual(["Cần hỗ trợ thêm", "Đang tiến bộ", "Khá", "Tốt", "Rất tốt"]);
  });
});

describe("copyImage", async () => {
  const { copyImage } = await import("@/features/evaluation/image");
  const png = "data:image/png;base64,iVBORw0KGgo=";
  it("writes a PNG ClipboardItem", async () => {
    const write = vi.fn(async () => {});
    class FakeItem { constructor(public items: Record<string, unknown>) {} }
    vi.stubGlobal("ClipboardItem", FakeItem);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Blob(["x"], { type: "image/png" }))));
    Object.defineProperty(navigator, "clipboard", { value: { write }, configurable: true });
    expect(await copyImage(png)).toBe("ok");
    const item = (write.mock.calls[0] as unknown as [FakeItem[]])[0][0];
    expect(Object.keys(item.items)).toEqual(["image/png"]);
  });
  it("reports unsupported browsers and failures", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    expect(await copyImage(png)).toBe("unsupported");
    vi.stubGlobal("ClipboardItem", class { constructor(public items: unknown) {} });
    Object.defineProperty(navigator, "clipboard", { value: { write: async () => { throw new Error("denied"); } }, configurable: true });
    expect(await copyImage(png)).toBe("failed");
  });
});

describe("evaluation picture header and footer", () => {
  const fakeCanvas = () => {
    const texts: { s: string; font: string }[] = [], images: unknown[] = [];
    const ctx: any = new Proxy({ font: "", fillStyle: "", letterSpacing: "0px" } as any, {
      get(t, k) {
        if (k === "fillText") return (s: string) => texts.push({ s, font: t.font });
        if (k === "drawImage") return (img: unknown) => images.push(img);
        if (k === "measureText") return (s: string) => ({ width: s.length * 10 });
        if (k === "createLinearGradient") return () => ({ addColorStop() {} });
        if (k in t) return t[k];
        return () => {};
      },
      set(t, k, v) { t[k] = v; return true; },
    });
    return { canvas: { width: 0, height: 0, getContext: () => ctx }, texts, images };
  };
  const ev: any = { scores: {}, overview: "Tốt" };

  it("uses the logo instead of the written name, a larger report label, and the phone in the footer", async () => {
    const { renderEvaluation } = await import("@/features/evaluation/image");
    const { canvas, texts, images } = fakeCanvas();
    const logo = { width: 640, height: 306 };
    renderEvaluation(canvas as any, ev, "An", "GK", "Tháng 12/2026", logo as any);
    expect(images).toEqual([logo]);
    expect(texts.map((t) => t.s)).not.toContain("Ms.Giang English");
    expect(texts.find((t) => t.s === "BÁO CÁO HỌC TẬP")!.font).toMatch(/ 2[2-9]px /);
    const foot = texts.map((t) => t.s).slice(-3);
    expect(foot).toEqual(["Ms.Giang English Center", "Điện thoại: 0962533505", "Cảm ơn quý phụ huynh đã đồng hành cùng con."]);
  });

  it("falls back to the written name when the logo could not load", async () => {
    const { renderEvaluation } = await import("@/features/evaluation/image");
    const { canvas, texts, images } = fakeCanvas();
    renderEvaluation(canvas as any, ev, "An", "GK", "Tháng 12/2026");
    expect(images).toEqual([]);
    expect(texts.map((t) => t.s)).toContain("Ms.Giang English");
  });
});

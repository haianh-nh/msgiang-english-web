import { describe, expect, it } from "vitest";
import { counts, filterItems, kindOfFile, sizeLabel, titleFromFile, valuesOf, type LibraryItem } from "@/features/library/derive";

const items: LibraryItem[] = [
  { id: "1", type: "pdf", title: "Unit 3 Animals worksheet", level: "G3", skill: "Reading", unit: "Unit 3", fileName: "u3.pdf" },
  { id: "2", type: "pdf", title: "Phonics", level: "G1", skill: "Speaking", unit: "", fileName: "phonics.pdf", uploadedBy: "Cô Chi" },
  { id: "3", type: "word", title: "Test", level: "G3", fileName: "t.docx" },
];
describe("library derive", () => {
  it("kind from the real file name", () => {
    expect(kindOfFile("Bài 1.PDF")).toBe("pdf");
    expect(kindOfFile("x.docx")).toBe("word");
    expect(kindOfFile("nghe.m4a")).toBe("audio");
    expect(kindOfFile("anh.png")).toBeNull();
  });
  it("filters within a kind, search is accent-insensitive", () => {
    expect(filterItems(items, "pdf", { q: "", level: "G3", skill: "", unit: "" }).map((i) => i.id)).toEqual(["1"]);
    expect(filterItems(items, "pdf", { q: "co chi", level: "", skill: "", unit: "" }).map((i) => i.id)).toEqual(["2"]);
    expect(filterItems(items, "pdf", { q: "doc", level: "", skill: "", unit: "" }).map((i) => i.id)).toEqual(["1"]); // "Đọc" label
    expect(valuesOf(items, "pdf", "level")).toEqual(["G1", "G3"]);
    expect(counts(items)).toEqual({ word: 1, pdf: 2, audio: 0 });
  });
  it("helpers", () => {
    expect(titleFromFile("Unit_3-animals.docx")).toBe("Unit 3 animals");
    expect(sizeLabel(4300000)).toBe("4.1 MB");
  });
});

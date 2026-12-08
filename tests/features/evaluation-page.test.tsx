import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
const draw = vi.hoisted(() => vi.fn(() => "data:image/png;base64,x"));
vi.mock("@/features/evaluation/image", () => ({ drawEvaluationImage: draw, copyImage: vi.fn() }));
import { EvaluationPage } from "@/features/evaluation/EvaluationPage";

const five = { Listening: 5, Speaking: 5, Reading: 4, Writing: 4, Vocabulary: 5, Participation: 5, Homework: 5 };
const classes = { classes: [
  { id: "c1", name: "G3.1", teacher: "Cô Chi", time: "17h30 - 19h00 Mon", students: [{ id: "s2", name: "Bình" }, { id: "s1", name: "An", studyNote: "Yếu phần đọc" }] },
  { id: "c2", name: "G3.2", teacher: "Cô Bích", time: "17h00 - 18h30 Tue", students: [{ id: "s3", name: "Chi" }] },
] };
function mockApi() {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
    if (url === "/api/classes") return json(classes);
    if (url.startsWith("/api/evaluations?")) {
      const month = new URL(url, "http://x").searchParams.get("month");
      return json({ items: month === "2026-12" ? [{ id: "e1", studentId: "s1", monthKey: "2026-12", scores: five, status: "published", comment: "Tốt", strengths: "", improvements: "", suggestion: "" }] : [] });
    }
    if (url === "/api/evaluations") return json({ ok: true });
    if (url.endsWith("/study-note")) return json({ ok: true });
    return json({}, 404);
  }));
  return calls;
}
const renderPage = () => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><EvaluationPage today="2026-12-06" /></SWRConfig>);
const posted = (calls: any[]) => calls.filter((c) => c.url === "/api/evaluations" && c.init?.method === "POST").map((c) => JSON.parse(String(c.init.body)));

describe("EvaluationPage", () => {
  it("first class open; students not evaluated say so instead of a fake 3.0", async () => {
    mockApi();
    renderPage();
    const g = await screen.findByRole("region", { name: "G3.1" });
    expect(within(g).getByText("Đã đánh giá 1/2")).toBeTruthy();
    expect(within(g).getByText("TB 4.7/5")).toBeTruthy();
    expect(within(within(g).getByRole("listitem", { name: "Bình" })).getByText("Chưa đánh giá")).toBeTruthy();
    expect(within(within(g).getByRole("listitem", { name: "An" })).getByText("4.7/5")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "G3.2" })).queryByRole("listitem")).toBeNull();
  });

  it("scores and saves a draft", async () => {
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.click(within(await screen.findByRole("listitem", { name: "Bình" })).getByRole("button", { name: "Đánh giá" }));
    const dlg = screen.getByRole("dialog");
    await u.click(within(dlg).getByRole("radio", { name: "Nghe 5" }));
    await u.type(within(dlg).getByLabelText("Điểm mạnh"), "Phát âm tốt");
    await u.click(within(dlg).getByRole("button", { name: "Lưu nháp" }));
    await vi.waitFor(() => expect(posted(calls)[0]).toMatchObject({ studentId: "s2", monthKey: "2026-12", status: "draft", strengths: "Phát âm tốt", scores: { Listening: 5, Speaking: 3 } }));
  });

  it("cannot mark sent without an overview comment", async () => {
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.click(within(await screen.findByRole("listitem", { name: "Bình" })).getByRole("button", { name: "Đánh giá" }));
    const dlg = screen.getByRole("dialog");
    await u.click(within(dlg).getByRole("button", { name: "Lưu và đánh dấu đã gửi" }));
    expect(within(dlg).getByRole("alert").textContent).toMatch(/nhận xét tổng quan/);
    expect(posted(calls)).toEqual([]);
    await u.type(within(dlg).getByLabelText(/Tổng quan/), "Con tiến bộ");
    await u.click(within(dlg).getByRole("button", { name: "Lưu và đánh dấu đã gửi" }));
    await vi.waitFor(() => expect(posted(calls)[0]).toMatchObject({ status: "published", comment: "Con tiến bộ" }));
  });

  it("closing with unsaved changes asks first", async () => {
    mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.click(within(await screen.findByRole("listitem", { name: "An" })).getByRole("button", { name: "Sửa" }));
    const dlg = screen.getByRole("dialog");
    await u.click(within(dlg).getByRole("radio", { name: "Nói 1" }));
    await u.click(within(dlg).getAllByRole("button", { name: "Đóng" })[1]);
    expect(screen.getByRole("dialog")).toBeTruthy();
    await u.click(within(dlg).getByRole("button", { name: "Bỏ thay đổi" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("search lists students across classes", async () => {
    mockApi();
    renderPage();
    await screen.findByRole("region", { name: "G3.1" });
    await userEvent.setup().type(screen.getByLabelText("Tìm học sinh"), "chi");
    const hit = screen.getByRole("listitem", { name: "Chi" });
    expect(within(hit).getByText("G3.2")).toBeTruthy();
  });

  it("shows the Tình trạng học under the name and edits it in place", async () => {
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    const an = within(await screen.findByRole("region", { name: "G3.1" })).getByRole("listitem", { name: "An" });
    expect(within(an).getByText("Yếu phần đọc")).toBeTruthy();
    await u.click(within(an).getByRole("button", { name: "Sửa tình trạng học của An" }));
    const box = within(an).getByLabelText("Tình trạng học của An");
    await u.clear(box);
    await u.type(box, "Đọc tiến bộ");
    await u.click(within(an).getByRole("button", { name: "Lưu" }));
    await vi.waitFor(() => expect(calls.some((c) => c.url === "/api/students/s1/study-note")).toBe(true));
    const req = calls.find((c) => c.url === "/api/students/s1/study-note")!;
    expect(req.init?.method).toBe("PATCH");
    expect(JSON.parse(String(req.init?.body))).toEqual({ studyNote: "Đọc tiến bộ" });
  });

  it("in the evaluation popup the note is edited but saved apart from the evaluation", async () => {
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    const an = within(await screen.findByRole("region", { name: "G3.1" })).getByRole("listitem", { name: "An" });
    await u.click(within(an).getByRole("button", { name: "Sửa" }));
    const box = screen.getByLabelText(/Tình trạng học \(chỉ giáo viên xem/) as HTMLInputElement;
    expect(box.value).toBe("Yếu phần đọc");
    await u.clear(box);
    await u.type(box, "Học tốt");
    await u.click(screen.getByRole("button", { name: "Lưu nháp" }));
    await vi.waitFor(() => expect(posted(calls)).toHaveLength(1));
    expect(JSON.parse(String(calls.find((c) => c.url === "/api/students/s1/study-note")!.init?.body))).toEqual({ studyNote: "Học tốt" });
    expect(JSON.stringify(posted(calls)[0])).not.toContain("Học tốt");
  });

  it("the parent image never carries the Tình trạng học", async () => {
    mockApi();
    renderPage();
    const u = userEvent.setup();
    const an = within(await screen.findByRole("region", { name: "G3.1" })).getByRole("listitem", { name: "An" });
    await u.click(within(an).getByRole("button", { name: "Tạo ảnh" }));
    expect(draw).toHaveBeenCalled();
    expect(JSON.stringify(draw.mock.calls)).not.toContain("Yếu phần đọc");
  });
});

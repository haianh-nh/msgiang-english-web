import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SWRConfig } from "swr";
import type { Role, SessionUser } from "@/lib/client/roles";

let currentUser: SessionUser;
vi.mock("@/lib/client/session", () => ({ useSession: () => ({ user: currentUser, logout: vi.fn() }) }));
import { LibraryPage } from "@/features/library/LibraryPage";

const asUser = (...roles: Role[]) => { currentUser = { id: "u", name: "U", phone: "0", email: "", roles, status: "active", mustChangePassword: false }; };
const items = [
  { id: "p1", type: "pdf", extension: "pdf", title: "Unit 3 worksheet", level: "G3", skill: "Reading", unit: "Unit 3", fileName: "u3.pdf", fileSize: 4300000 },
  { id: "w1", type: "word", extension: "docx", title: "Test G1", level: "G1", skill: "Grammar", fileName: "t.docx" },
];

function mockApi() {
  const calls: { url: string; init?: RequestInit }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const json = (b: unknown) => new Response(JSON.stringify(b));
    if (url === "/api/library" && (!init?.method || init.method === "GET")) return json({ items });
    if (url === "/api/library/upload-url") return json({ path: "uploads/pdf/1-x-bai.pdf", signedUrl: "https://storage.test/upload?token=t" });
    if (url === "/api/library" && init?.method === "POST") return json({ item: { ...items[0], id: "new", title: JSON.parse(String(init.body)).title } });
    if (url.endsWith("/preview")) return json({ previewable: true, html: "<p>Nội dung</p><script>alert(1)</script>" });
    return json({ ok: true });
  }));
  return calls;
}
class FakeXHR {
  static last: FakeXHR;
  method = ""; url = ""; headers: Record<string, string> = {}; body: unknown; status = 200;
  upload: { onprogress?: (e: any) => void } = {};
  onload?: () => void; onerror?: () => void;
  constructor() { FakeXHR.last = this; }
  open(m: string, u: string) { this.method = m; this.url = u; }
  setRequestHeader(k: string, v: string) { this.headers[k] = v; }
  send(b: unknown) { this.body = b; this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 1 }); setTimeout(() => this.onload?.(), 0); }
}
const renderPage = () => render(<SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}><LibraryPage /></SWRConfig>);

describe("LibraryPage", () => {
  it("tabs with counts, filters within the tab, files open through the login-checked route", async () => {
    asUser("teacher");
    mockApi();
    renderPage();
    const card = await screen.findByRole("listitem", { name: "Unit 3 worksheet" });
    expect(screen.getByRole("tab", { name: /PDF 1/ }).getAttribute("aria-selected")).toBe("true");
    expect(within(card).getByText("G3 · Đọc · Unit 3")).toBeTruthy();
    expect(within(card).getByRole("link", { name: "Tải xuống" }).getAttribute("href")).toBe("/api/library/p1/file?download=1");
    expect(within(card).queryByRole("button", { name: "Xóa" })).toBeNull(); // teachers cannot delete
    await userEvent.setup().click(screen.getByRole("tab", { name: /Word 1/ }));
    expect(screen.getByRole("listitem", { name: "Test G1" })).toBeTruthy();
  });

  it("uploads straight to storage, then saves the details", async () => {
    asUser("teacher");
    const calls = mockApi();
    vi.stubGlobal("XMLHttpRequest", FakeXHR as any);
    renderPage();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("button", { name: "+ Tải tài liệu lên" }));
    const dlg = screen.getByRole("dialog");
    await u.upload(within(dlg).getByLabelText("Chọn file"), new File(["%PDF"], "Bài_tập-unit 4.pdf", { type: "application/pdf" }));
    expect((within(dlg).getByLabelText("Tên tài liệu") as HTMLInputElement).value).toBe("Bài tập unit 4");
    await u.clear(within(dlg).getByLabelText("Khối / Level"));
    await u.type(within(dlg).getByLabelText("Khối / Level"), "G4");
    await u.click(within(dlg).getByRole("button", { name: "Tải lên" }));
    await vi.waitFor(() => expect(calls.some((c) => c.url === "/api/library" && c.init?.method === "POST")).toBe(true));
    expect(JSON.parse(String(calls.find((c) => c.url === "/api/library/upload-url")!.init!.body))).toEqual({ fileName: "Bài_tập-unit 4.pdf", fileSize: 4, mimeType: "application/pdf" });
    expect(FakeXHR.last.method).toBe("PUT");
    expect(FakeXHR.last.url).toBe("https://storage.test/upload?token=t");
    const saved = JSON.parse(String(calls.find((c) => c.url === "/api/library" && c.init?.method === "POST")!.init!.body));
    expect(saved).toMatchObject({ path: "uploads/pdf/1-x-bai.pdf", title: "Bài tập unit 4", level: "G4" });
    expect(await screen.findByRole("status")).toBeTruthy();
  });

  it("rejects other file types before uploading", async () => {
    asUser("teacher");
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup({ applyAccept: false });
    await u.click(await screen.findByRole("button", { name: "+ Tải tài liệu lên" }));
    const dlg = screen.getByRole("dialog");
    await u.upload(within(dlg).getByLabelText("Chọn file"), new File(["x"], "anh.png", { type: "image/png" }));
    expect(within(dlg).getByRole("alert").textContent).toMatch(/Chỉ nhận file/);
    expect(calls.some((c) => c.url === "/api/library/upload-url")).toBe(false);
  });

  it("managers delete with a second click", async () => {
    asUser("manager");
    const calls = mockApi();
    renderPage();
    const u = userEvent.setup();
    const card = await screen.findByRole("listitem", { name: "Unit 3 worksheet" });
    await u.click(within(card).getByRole("button", { name: "Xóa" }));
    expect(calls.some((c) => c.init?.method === "DELETE")).toBe(false);
    await u.click(within(card).getByRole("button", { name: "Xác nhận xóa" }));
    await vi.waitFor(() => expect(calls.find((c) => c.init?.method === "DELETE")!.url).toBe("/api/library/p1"));
  });

  it("Word preview is shown in a sandboxed frame", async () => {
    asUser("teacher");
    mockApi();
    renderPage();
    const u = userEvent.setup();
    await u.click(await screen.findByRole("tab", { name: /Word/ }));
    await u.click(within(screen.getByRole("listitem", { name: "Test G1" })).getByRole("button", { name: "Xem trước" }));
    const frame = (await within(screen.getByRole("dialog")).findByTitle("Xem trước Test G1")) as HTMLIFrameElement;
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("srcdoc")).toContain("Nội dung");
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ImageDrop } from "@/components/ui/ImageDrop";

function Host({ onPick, existing = "" }: { onPick: (f: File | null) => void; existing?: string }) {
  const [file, setFile] = useState<File | null>(null);
  return <ImageDrop label="Ảnh hóa đơn" file={file} existingUrl={existing} onChange={(f) => { setFile(f); onPick(f); }} />;
}
const png = (name = "a.png") => new File(["x"], name, { type: "image/png" });

describe("ImageDrop", () => {
  beforeEach(() => { (URL as any).createObjectURL = vi.fn(() => "blob:preview"); (URL as any).revokeObjectURL = vi.fn(); });
  afterEach(() => vi.restoreAllMocks());

  it("picks a file from the computer and shows it, then can remove it", async () => {
    const onPick = vi.fn();
    render(<Host onPick={onPick} />);
    await userEvent.upload(screen.getByLabelText("Chọn ảnh từ máy"), png());
    expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ name: "a.png" }));
    expect((screen.getByRole("img", { name: "Ảnh hóa đơn" }) as HTMLImageElement).src).toBe("blob:preview");
    await userEvent.click(screen.getByRole("button", { name: "Bỏ ảnh" }));
    expect(onPick).toHaveBeenLastCalledWith(null);
  });

  it("accepts an image dragged in from a folder", () => {
    const onPick = vi.fn();
    render(<Host onPick={onPick} />);
    fireEvent.drop(screen.getByRole("group", { name: "Ảnh hóa đơn" }), { dataTransfer: { files: [png("keo.jpg")], types: ["Files"] } });
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ name: "keo.jpg" }));
  });

  it("accepts a copied image pasted with Ctrl+V, and names it", () => {
    const onPick = vi.fn();
    render(<Host onPick={onPick} />);
    const blob = new File(["x"], "", { type: "image/png" });
    fireEvent.paste(document, { clipboardData: { items: [{ kind: "file", type: "image/png", getAsFile: () => blob }], files: [blob] } });
    const f = onPick.mock.calls[0][0] as File;
    expect(f.type).toBe("image/png");
    expect(f.name).toMatch(/\.png$/);
  });

  it("refuses files that are not images, and shows the current image when there is one", () => {
    const onPick = vi.fn();
    render(<Host onPick={onPick} existing="https://x/qr.png" />);
    expect((screen.getByRole("img", { name: "Ảnh hóa đơn" }) as HTMLImageElement).src).toBe("https://x/qr.png");
    fireEvent.drop(screen.getByRole("group", { name: "Ảnh hóa đơn" }), { dataTransfer: { files: [new File(["x"], "a.pdf", { type: "application/pdf" })], types: ["Files"] } });
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toMatch(/Chỉ nhận ảnh/);
  });
});

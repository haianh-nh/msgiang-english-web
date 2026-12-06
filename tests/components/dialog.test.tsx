import { describe, expect, it } from "vitest";
import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Dialog } from "@/components/ui/Dialog";

function Form({ onClosed }: { onClosed: () => void }) {
  const [v, setV] = useState("");
  // onClose is a new function on every render, as in real dialogs.
  return (
    <Dialog title="T" onClose={() => onClosed()}>
      <label>Ghi chú<textarea value={v} onChange={(e) => setV(e.target.value)} /></label>
    </Dialog>
  );
}

describe("Dialog", () => {
  it("typing with spaces keeps focus in the field and does not close the dialog", async () => {
    let closed = 0;
    render(<Form onClosed={() => closed++} />);
    const u = userEvent.setup();
    await u.click(screen.getByLabelText("Ghi chú"));
    await u.keyboard("Con tiến bộ rất nhanh");
    expect((screen.getByLabelText("Ghi chú") as HTMLTextAreaElement).value).toBe("Con tiến bộ rất nhanh");
    expect(closed).toBe(0);
    await u.keyboard("{Escape}");
    expect(closed).toBe(1);
  });
});

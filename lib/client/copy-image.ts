/**
 * Copies the PNG to the clipboard (paste into Zalo with Ctrl+V / long-press).
 * The blob is passed as a promise so Safari keeps the click as the user gesture.
 */
export async function copyImage(dataUrl: string): Promise<"ok" | "unsupported" | "failed"> {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  if (!nav?.clipboard?.write || typeof ClipboardItem === "undefined") return "unsupported";
  try {
    const blob = fetch(dataUrl).then((r) => r.blob());
    await nav.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    return "ok";
  } catch {
    return "failed";
  }
}

"use client";

import { useEffect, useId, useRef, useState } from "react";
import s from "./image-drop.module.css";

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/heic": "heic" };

/** A copied screenshot arrives without a name; give it one so the upload knows its type. */
function named(f: File): File {
  if (f.name && /\.[a-z0-9]+$/i.test(f.name)) return f;
  const ext = EXT[f.type] || "png";
  return new File([f], `anh-dan-${Date.now()}.${ext}`, { type: f.type || "image/png" });
}

/**
 * Image picker: choose a file, drag one in from a folder, or paste a copied image (Ctrl/Cmd+V
 * anywhere while it is on screen). Shows the picked image, or the current one when there is one.
 */
export function ImageDrop({ label, file, existingUrl = "", onChange, maxMb = 4, hint }: {
  label: string; file: File | null; existingUrl?: string; onChange: (f: File | null) => void; maxMb?: number; hint?: string;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState("");

  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const take = (f: File | null | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return setError("Chỉ nhận ảnh (PNG, JPG, WEBP, HEIC).");
    if (f.size > maxMb * 1024 * 1024) return setError(`Ảnh tối đa ${maxMb} MB.`);
    setError("");
    onChange(named(f));
  };

  // Paste works anywhere in the open form; text pastes into inputs are left alone.
  const takeRef = useRef(take);
  takeRef.current = take;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items || []).find((i) => i.kind === "file" && i.type.startsWith("image/"));
      const f = item?.getAsFile();
      if (!f) return;
      e.preventDefault();
      takeRef.current(f);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  const shown = preview || (file ? "" : existingUrl);
  return (
    <div
      className={s.drop}
      role="group"
      aria-label={label}
      data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer?.files?.[0]); }}
    >
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={s.preview} src={shown} alt={label} />
      ) : <span className={s.placeholder} aria-hidden>🖼️</span>}
      <div className={s.text}>
        <b>{file ? file.name : shown ? "Ảnh hiện tại" : "Kéo ảnh vào đây"}</b>
        <span>{hint || "hoặc dán ảnh đã copy (Ctrl+V), hoặc chọn từ máy"}</span>
        <div className={s.buttons}>
          <input id={id} ref={input} className={s.file} type="file" accept="image/png,image/jpeg,image/webp,image/heic" aria-label="Chọn ảnh từ máy"
            onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
          <label htmlFor={id} className={s.pick} aria-hidden>{shown ? "Chọn ảnh khác" : "Chọn ảnh"}</label>
          {file && <button type="button" className={s.remove} onClick={() => { setError(""); onChange(null); }}>Bỏ ảnh</button>}
        </div>
        {error && <span className={s.error} role="alert">{error}</span>}
      </div>
    </div>
  );
}

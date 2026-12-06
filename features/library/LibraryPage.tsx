"use client";

import { useRef, useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { Dialog, Field, dangerClass, formGridClass } from "@/components/ui/Dialog";
import { apiDelete, apiPost, ApiError, swrFetcher } from "@/lib/client/api";
import { canManage } from "@/lib/client/roles";
import { useSession } from "@/lib/client/session";
import { useAction } from "@/lib/client/use-action";
import { ACCEPT, counts, filterItems, KINDS, kindOfFile, MAX_FILE, SKILL_LABELS, sizeLabel, titleFromFile, valuesOf, type Filters, type Kind, type LibraryItem } from "./derive";
import s from "./library.module.css";

const fileUrl = (id: string, download = false) => `/api/library/${encodeURIComponent(id)}/file${download ? "?download=1" : ""}`;
const dateLabel = (iso?: string) => (iso ? new Date(iso).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : "");

export function LibraryPage() {
  const { user } = useSession();
  const manager = canManage(user);
  const [kind, setKind] = useState<Kind>("pdf");
  const [f, setF] = useState<Filters>({ q: "", level: "", skill: "", unit: "" });
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<LibraryItem | null>(null);
  const [confirmDelete, setConfirmDelete] = useState("");
  const [flash, setFlash] = useState("");
  const [error, setError] = useState("");
  const q = useSWR<{ items: LibraryItem[] }>("/api/library", swrFetcher as any);
  const items = q.data?.items || [];
  const shown = filterItems(items, kind, f);
  const c = counts(items);

  async function remove(item: LibraryItem) {
    if (confirmDelete !== item.id) return setConfirmDelete(item.id);
    setError("");
    try {
      await apiDelete(`/api/library/${encodeURIComponent(item.id)}`);
      setConfirmDelete("");
      setFlash(`Đã xóa “${item.title}”.`);
      q.mutate();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không xóa được tài liệu.");
    }
  }

  const select = (key: "level" | "skill" | "unit", label: string) => (
    <label className={s.filter}>
      <span>{label}</span>
      <select value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
        <option value="">Tất cả</option>
        {valuesOf(items, kind, key).map((v) => <option key={v} value={v}>{key === "skill" ? SKILL_LABELS[v] || v : v}</option>)}
      </select>
    </label>
  );

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Thư viện bài tập</h1>
          <p className={s.sub}>File Word, PDF và Audio dùng chung cho giáo viên.</p>
        </div>
        <Button type="button" onClick={() => setUploading(true)}>+ Tải tài liệu lên</Button>
      </header>

      {flash && <p className={s.flash} role="status">{flash}</p>}
      {error && <p className={s.error} role="alert">{error}</p>}

      <div className={s.tabs} role="tablist" aria-label="Loại tài liệu">
        {KINDS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => { setKind(k); setF({ q: f.q, level: "", skill: "", unit: "" }); }}>
            {label} <span>{c[k]}</span>
          </button>
        ))}
      </div>

      <div className={s.toolbar}>
        <label className={s.filter} data-grow>
          <span>Tìm tài liệu</span>
          <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Tên, file, unit, người tải lên…" />
        </label>
        {select("level", "Khối / Level")}
        {select("skill", "Kỹ năng")}
        {select("unit", "Unit / Chủ đề")}
        {(f.q || f.level || f.skill || f.unit) && <Button variant="ghost" size="sm" type="button" onClick={() => setF({ q: "", level: "", skill: "", unit: "" })}>Xóa lọc</Button>}
      </div>

      {q.error ? <ErrorState message={"Không tải được thư viện: " + (q.error as Error).message} onRetry={() => q.mutate()} />
        : !q.data ? <Skeleton lines={6} />
        : shown.length === 0 ? <EmptyState text="Chưa có tài liệu phù hợp." />
        : (
          <ul className={s.grid}>
            {shown.map((item) => (
              <li key={item.id} className={s.card} aria-label={item.title}>
                <div className={s.cardHead}>
                  <h2>{item.title}</h2>
                  <span className={s.kind} data-kind={item.type}>{item.extension?.toUpperCase() || item.type.toUpperCase()}</span>
                </div>
                <p className={s.meta}>{[item.level || "All", SKILL_LABELS[item.skill || ""] || item.skill, item.unit].filter(Boolean).join(" · ")}</p>
                <p className={s.meta}>{dateLabel(item.createdAt)}{item.uploadedBy ? ` · ${item.uploadedBy}` : ""}{item.fileSize ? ` · ${sizeLabel(item.fileSize)}` : ""}</p>
                {item.type === "audio" && <audio controls preload="none" src={fileUrl(item.id)} className={s.audio} />}
                <div className={s.actions}>
                  {item.type !== "audio" && <Button variant="ghost" size="sm" type="button" onClick={() => setPreview(item)}>Xem trước</Button>}
                  <a className={s.download} href={fileUrl(item.id, true)}>Tải xuống</a>
                  {manager && (
                    <Button variant="ghost" size="sm" type="button" onClick={() => remove(item)}>
                      {confirmDelete === item.id ? "Xác nhận xóa" : "Xóa"}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

      {uploading && (
        <UploadDialog onClose={() => setUploading(false)}
          onDone={(item) => { setUploading(false); setKind(item.type); setFlash(`Đã tải lên “${item.title}”.`); q.mutate(); }} />
      )}
      {preview && <PreviewDialog item={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

/** Upload in two steps: a one-time storage URL, then the file goes straight to storage (no 4.5MB limit). */
function putFile(url: string, file: File, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(`Tải file lên thất bại (${xhr.status}).`, xhr.status)));
    xhr.onerror = () => reject(new ApiError("Mất kết nối khi tải file lên.", 0));
    xhr.send(file);
  });
}

function UploadDialog({ onClose, onDone }: { onClose: () => void; onDone: (item: LibraryItem) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [m, setM] = useState({ title: "", level: "All", skill: "Other", unit: "" });
  const [progress, setProgress] = useState(0);
  const act = useAction();
  const inputRef = useRef<HTMLInputElement>(null);

  function pick(f: File | null) {
    act.setError("");
    if (!f) return setFile(null);
    if (!kindOfFile(f.name, f.type)) return act.setError("Chỉ nhận file Word (.doc, .docx), PDF hoặc Audio (.mp3, .wav, .m4a, .aac).");
    if (f.size > MAX_FILE) return act.setError("File quá lớn, tối đa 50MB.");
    setFile(f);
    if (!m.title) setM({ ...m, title: titleFromFile(f.name) });
  }

  async function submit() {
    if (!file) return act.setError("Chọn file cần tải lên.");
    if (!m.title.trim()) return act.setError("Nhập tên tài liệu.");
    let item: LibraryItem | undefined;
    const ok = await act.run(async () => {
      setProgress(0);
      const up = await apiPost<{ path: string; signedUrl: string }>("/api/library/upload-url", { fileName: file.name, fileSize: file.size, mimeType: file.type });
      await putFile(up.signedUrl, file, setProgress);
      const saved = await apiPost<{ item: LibraryItem }>("/api/library", {
        path: up.path, fileName: file.name, mimeType: file.type, title: m.title.trim(), level: m.level.trim() || "All", skill: m.skill, unit: m.unit.trim(),
      });
      item = saved.item;
    }, "Không tải được tài liệu lên.");
    if (ok && item) onDone(item);
  }

  return (
    <Dialog title="Tải tài liệu lên" onClose={onClose} busy={act.busy} error={act.error}
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={submit} disabled={act.busy || !file}>{act.busy ? `Đang tải… ${progress}%` : "Tải lên"}</Button>
      </>}>
      <label className={s.drop} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files?.[0] || null); }}>
        <input ref={inputRef} type="file" accept={ACCEPT} aria-label="Chọn file" onChange={(e) => pick(e.target.files?.[0] || null)} />
        <b>{file ? file.name : "Chọn hoặc kéo thả file vào đây"}</b>
        <span>{file ? sizeLabel(file.size) : "Word (.doc, .docx), PDF, Audio (.mp3, .wav, .m4a, .aac) · tối đa 50MB"}</span>
      </label>
      {act.busy && <progress className={s.progress} max={100} value={progress} aria-label="Tiến độ tải lên" />}
      <div className={formGridClass}>
        <Field label="Tên tài liệu" full><input value={m.title} onChange={(e) => setM({ ...m, title: e.target.value })} maxLength={200} /></Field>
        <Field label="Khối / Level"><input value={m.level} onChange={(e) => setM({ ...m, level: e.target.value })} placeholder="VD: G3" maxLength={60} /></Field>
        <Field label="Kỹ năng">
          <select value={m.skill} onChange={(e) => setM({ ...m, skill: e.target.value })}>
            {Object.entries(SKILL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Unit / Chủ đề" full><input value={m.unit} onChange={(e) => setM({ ...m, unit: e.target.value })} placeholder="VD: Unit 3 - Animals" maxLength={120} /></Field>
      </div>
    </Dialog>
  );
}

type PreviewData = { previewable: boolean; html?: string; message?: string };
function PreviewDialog({ item, onClose }: { item: LibraryItem; onClose: () => void }) {
  const isDocx = item.type === "word";
  const pq = useSWR<PreviewData>(isDocx ? `/api/library/${encodeURIComponent(item.id)}/preview` : null, swrFetcher as any);
  return (
    <Dialog title={item.title} subtitle={item.fileName} onClose={onClose} size="lg"
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose}>Đóng</Button>
        <a className={s.download} href={fileUrl(item.id, true)}>Tải xuống</a>
      </>}>
      {item.type === "pdf" ? (
        <iframe className={s.frame} title={`Xem trước ${item.title}`} src={fileUrl(item.id)} />
      ) : pq.error ? <p className={dangerClass}>{(pq.error as Error).message}</p>
        : !pq.data ? <Skeleton lines={6} />
        : pq.data.previewable && pq.data.html ? (
          // Rendered in a sandboxed frame: the Word file's HTML can never run scripts in the app.
          <iframe className={s.frame} title={`Xem trước ${item.title}`} sandbox=""
            srcDoc={`<!doctype html><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;line-height:1.5;padding:16px;color:#1f2937}img{max-width:100%;height:auto}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px}</style>${pq.data.html}`} />
        ) : <p className={dangerClass}>{pq.data.message || "Không xem trước được tài liệu này. Hãy tải xuống để mở."}</p>}
    </Dialog>
  );
}

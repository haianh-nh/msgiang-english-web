"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { Dialog, noticeClass } from "@/components/ui/Dialog";
import { apiUpload } from "@/lib/client/api";
import { useAction } from "@/lib/client/use-action";
import s from "./classes.module.css";

type Result = { rows: number; classCount: number; studentCount: number; skipped: number; errors: { row: number; error: string }[] };
const MAX = 4 * 1024 * 1024; // under the 4.5 MB request cap of the host

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const act = useAction();
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  async function submit() {
    if (!file) return act.setError("Chọn file Excel hoặc CSV.");
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) return act.setError("Chỉ nhận file .xlsx, .xls hoặc .csv.");
    if (file.size > MAX) return act.setError("File lớn hơn 4 MB, hãy chia nhỏ.");
    const form = new FormData();
    form.append("file", file);
    await act.run(async () => setResult(await apiUpload<Result>("/api/import/classes", form)), "Không nhập được file.");
  }

  return (
    <Dialog title="Nhập lớp từ Excel" onClose={onClose} busy={act.busy} error={act.error}
      footer={result
        ? <Button type="button" onClick={onClose}>Xong</Button>
        : <><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button><Button type="button" onClick={submit} disabled={act.busy || !file}>{act.busy ? "Đang nhập…" : "Nhập"}</Button></>}>
      {result ? (
        <div aria-live="polite">
          <p className={noticeClass}>Đã đọc {result.rows} dòng: thêm {result.classCount} lớp mới, {result.studentCount} học sinh mới{result.skipped ? `, bỏ qua ${result.skipped} dòng thiếu tên lớp` : ""}.</p>
          {result.errors.length > 0 && (
            <ul className={s.importErrors} aria-label="Dòng lỗi">
              {result.errors.slice(0, 50).map((e) => <li key={e.row}>Dòng {e.row}: {e.error}</li>)}
            </ul>
          )}
        </div>
      ) : (
        <>
          <p className={noticeClass}>Mỗi dòng là một học sinh. Cột bắt buộc: tên lớp; nên có tên học sinh, giáo viên, SĐT phụ huynh, lịch học. Học sinh trùng tên trong cùng lớp sẽ không thêm lại. Lớp đã có giữ nguyên lịch học.</p>
          <p><a href="/import-template.xlsx" download>Tải file mẫu (.xlsx)</a> · <a href="/import-template.csv" download>.csv</a></p>
          <label>
            File
            <input type="file" accept=".xlsx,.xls,.csv" onChange={(e) => { setFile(e.target.files?.[0] || null); act.setError(""); }} />
          </label>
        </>
      )}
    </Dialog>
  );
}

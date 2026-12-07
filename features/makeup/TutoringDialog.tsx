"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { ClashNotice } from "@/components/ui/ClashNotice";
import { apiPost, ApiError, clashOf } from "@/lib/client/api";
import { matches, monthLabel, type PendingRow } from "./derive";
import s from "./makeup.module.css";

type Teacher = { id: string; name?: string; status?: string };
type Props = { pending: PendingRow[]; teachers: Teacher[]; today: string; onClose: () => void; onDone: (message: string) => void };

export function TutoringDialog({ pending, teachers, today, onClose, onDone }: Props) {
  const [f, setF] = useState({ name: "", teacherId: "", taId: "", date: today, start: "19:00", end: "20:30" });
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [clash, setClash] = useState<ReturnType<typeof clashOf>>(null);
  useEffect(() => setClash(null), [f.teacherId, f.taId, f.date, f.start, f.end, picked]);
  const active = teachers.filter((t) => t.status !== "inactive");
  const shown = pending.filter((r) => matches(query, r.studentName, r.sourceClassName, r.label, monthLabel(r.month)));

  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  async function submit() {
    if (!f.name.trim()) return setError("Nhập tên lớp học kèm.");
    if (!f.teacherId) return setError("Chọn giáo viên dạy.");
    if (f.taId && f.taId === f.teacherId) return setError("Giáo viên chính và TA không nên là cùng một người.");
    if (!f.date || !f.start || !f.end || f.start >= f.end) return setError("Ngày hoặc giờ học chưa hợp lệ.");
    if (!picked.size) return setError("Chọn ít nhất một học sinh.");
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await apiPost("/api/schedule/tutoring", {
        name: f.name.trim(), teacherId: f.teacherId, assistantTeacherId: f.taId, date: f.date, start: f.start, end: f.end, absenceIds: [...picked],
        confirmTeacherConflicts: clash?.kind === "teacher",
      });
      onDone(`Đã tạo lớp học kèm ${f.name.trim()} với ${picked.size} học sinh.`);
    } catch (e) {
      setClash(clashOf(e));
      setError(e instanceof ApiError ? e.message : "Không tạo được lớp học kèm, thử lại.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className={s.backdrop} onClick={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="tut-title" className={s.dialog} onClick={(e) => e.stopPropagation()}>
        <header className={s.dialogHead}>
          <div>
            <h2 id="tut-title">Thêm lớp học kèm</h2>
            <p>Chọn học sinh chờ học bù từ mọi tháng chưa xóa</p>
          </div>
          <button type="button" className={s.close} onClick={onClose} disabled={busy} aria-label="Đóng">×</button>
        </header>
        <div className={s.body}>
          <div className={s.formGrid}>
            <label className={s.field}>Tên lớp học kèm
              <input value={f.name} placeholder="VD: Học kèm G3.3 tối thứ 7" onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} />
            </label>
            <label className={s.field}>Giáo viên dạy
              <select value={f.teacherId} onChange={(e) => setF({ ...f, teacherId: e.target.value })}>
                <option value="">Chọn giáo viên</option>
                {active.map((t) => <option key={t.id} value={t.id}>{t.name || "Giáo viên"}</option>)}
              </select>
            </label>
            <label className={s.field}>TA
              <select value={f.taId} onChange={(e) => setF({ ...f, taId: e.target.value })}>
                <option value="">Không chọn TA</option>
                {active.map((t) => <option key={t.id} value={t.id}>{t.name || "Giáo viên"}</option>)}
              </select>
            </label>
            <label className={s.field}>Ngày dạy
              <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
            </label>
            <label className={s.field}>Giờ bắt đầu
              <input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} />
            </label>
            <label className={s.field}>Giờ kết thúc
              <input type="time" value={f.end} onChange={(e) => setF({ ...f, end: e.target.value })} />
            </label>
          </div>
          {f.date && f.date < today && (
            <p className={s.muted} role="note">Đang thêm buổi học kèm đã diễn ra. Sau khi tạo, mở Lịch dạy ngày {f.date.split("-").reverse().join("/")} để điểm danh, học sinh mới được tính là đã học bù.</p>
          )}
          <label className={s.field}>Tìm học sinh
            <input value={query} placeholder="Tên, lớp, buổi vắng, tháng…" onChange={(e) => setQuery(e.target.value)} />
          </label>
          <p className={s.muted}>Đã chọn {picked.size} học sinh</p>
          <ul className={s.checkList}>
            {shown.map((r) => (
              <li key={r.absence.id}>
                <label className={s.option}>
                  <input type="checkbox" checked={picked.has(r.absence.id)} onChange={() => toggle(r.absence.id)} />
                  <span className={s.optionMain}>
                    <b>{r.studentName} · {r.sourceClassName}</b>
                    <span>{r.label} · {monthLabel(r.month)}</span>
                  </span>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className={s.muted}>Không còn học sinh chờ xếp học bù.</li>}
          </ul>
        </div>
        {error && <p className={s.error} role="alert">{error}</p>}
        <div style={{ padding: "0 20px" }}><ClashNotice clash={clash} /></div>
        <footer className={s.dialogFoot}>
          <Button variant="ghost" type="button" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button type="button" onClick={submit} disabled={busy}>{busy ? "Đang tạo…" : clash?.kind === "teacher" ? "Vẫn tạo dù trùng giờ" : "Tạo lớp học kèm"}</Button>
        </footer>
      </div>
    </div>
  );
}

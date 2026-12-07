"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { apiDelete, apiPost, ApiError, clashOf } from "@/lib/client/api";
import { ClashNotice } from "@/components/ui/ClashNotice";
import { canTuition, type SessionUser } from "@/lib/client/roles";
import { addDaysYmd, vnDateLabel, weekdayOf } from "@/lib/client/vn-time";
import { sessionLabel } from "./attendance";
import { dayKeyOfWeekday } from "./sessions";
import type { WeekSession } from "./week";
import s from "./schedule.module.css";

export const CLASS_TIME_SLOTS = [
  ["09:00", "10:30"], ["15:30", "17:00"], ["16:30", "18:00"], ["17:00", "18:30"],
  ["17:30", "19:00"], ["18:00", "19:30"], ["18:30", "20:00"],
] as const;

type Teacher = { id: string; name?: string; status?: string };
type Props = {
  session: WeekSession;
  mode: "cancel" | "cancelled";
  teachers: Teacher[];
  user: SessionUser;
  onClose: () => void;
  onDone: (message: string) => void;
};

export function SessionManageDialog({ session, mode, teachers, user, onClose, onDone }: Props) {
  const [reason, setReason] = useState("Trung tâm cho nghỉ lớp");
  const [absenceType, setAbsenceType] = useState<"" | "teacher" | "center">("");
  const [editingMakeup, setEditingMakeup] = useState(false);
  const [confirm, setConfirm] = useState<"" | "reopen" | "dropMakeup">("");
  const [error, setError] = useState("");
  const [clash, setClash] = useState<ReturnType<typeof clashOf>>(null);

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const tuition = canTuition(user);
  const m = session.makeup;

  const [form, setForm] = useState(() => ({
    date: m?.date || addDaysYmd(session.date, 7),
    slot: `${m?.start || session.start}-${m?.end || session.end}`,
    teacherId: m?.teacherId || session.teacherId || "",
    reason: m?.reason || "Dạy bù buổi nghỉ",
  }));
  const slots = CLASS_TIME_SLOTS.map(([a, b]) => `${a}-${b}`);
  if (!slots.includes(form.slot)) slots.unshift(form.slot);
  const activeTeachers = teachers.filter((t) => t.status !== "inactive" || t.id === form.teacherId);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Focus once on open; re-running on every render moved focus to "×" while typing.
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busyRef.current && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A confirmed clash only covers the slot it was shown for.
  useEffect(() => setClash(null), [form.date, form.slot, form.teacherId]);

  async function run(action: () => Promise<unknown>, message: string) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      onDone(message);
    } catch (e) {
      setClash(clashOf(e));
      setError(e instanceof ApiError ? e.message : "Không thực hiện được, thử lại.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const base = { sessionKey: session.key, classId: session.classId, date: session.date, day: session.day, start: session.start, end: session.end };
  const cancelSession = () => {
    if (!absenceType) { setError("Chọn ai nghỉ: Giáo viên nghỉ hay Trung tâm nghỉ."); return; }
    run(() => apiPost("/api/schedule/cancellations", { ...base, reason: reason.trim() || "Trung tâm cho nghỉ lớp", absenceType }), `Đã cho nghỉ ${session.className} (${sessionLabel(session)}).`);
  };
  const reopen = () =>
    run(() => apiDelete(`/api/schedule/cancellations?sessionKey=${encodeURIComponent(session.key)}`), `Đã mở lại buổi ${session.className}.`);
  const dropMakeup = () =>
    run(() => apiDelete(`/api/schedule/class-makeup?sourceSessionKey=${encodeURIComponent(session.key)}`), "Đã hủy lịch dạy bù.");
  const saveMakeup = () => {
    const [start, end] = form.slot.split("-");
    if (!form.date) return setError("Chọn ngày dạy bù.");
    if (!form.teacherId) return setError("Chọn giáo viên dạy bù.");
    const teacherName = teachers.find((t) => t.id === form.teacherId)?.name || "";
    run(
      () => apiPost("/api/schedule/class-makeup", {
        sourceSessionKey: session.key, classId: session.classId, date: form.date, day: dayKeyOfWeekday(weekdayOf(form.date)),
        start, end, reason: form.reason, teacherId: form.teacherId, teacherName,
        confirmTeacherConflicts: clash?.kind === "teacher",
      }),
      `Đã lưu lịch dạy bù ${vnDateLabel(form.date)} ${start}–${end}.`,
    );
  };

  return (
    <div className={s.backdrop} onClick={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="manage-title" className={`${s.dialog} ${s.dialogSmall}`} onClick={(e) => e.stopPropagation()}>
        <header className={s.dialogHead}>
          <div>
            <h2 id="manage-title">{mode === "cancel" ? `Cho nghỉ ${session.className}` : `${session.className} · Đã nghỉ`}</h2>
            <p>{sessionLabel(session)}</p>
          </div>
          <button ref={closeRef} type="button" className={s.close} onClick={onClose} disabled={busy} aria-label="Đóng">×</button>
        </header>

        <div className={s.manageBody}>
          {mode === "cancel" ? (
            <>
              <fieldset className={s.field} style={{ border: 0, padding: 0, margin: 0 }}>
                <legend>Ai nghỉ?</legend>
                <label><input type="radio" name="absenceType" checked={absenceType === "teacher"} onChange={() => setAbsenceType("teacher")} /> Giáo viên nghỉ <small>(lương cứng bị trừ tiền giờ)</small></label>
                <label><input type="radio" name="absenceType" checked={absenceType === "center"} onChange={() => setAbsenceType("center")} /> Trung tâm nghỉ (lễ, thời tiết…)</label>
              </fieldset>
              <label className={s.field}>
                Lý do cho nghỉ
                <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
              </label>
              <p className={s.notice}>
                {tuition
                  ? "Cả lớp nghỉ buổi này. Mỗi học sinh được khấu trừ tiền buổi nghỉ vào học phí tháng sau."
                  : "Cả lớp nghỉ buổi này. Hệ thống sẽ cập nhật dữ liệu liên quan theo quy định của trung tâm."}
              </p>
            </>
          ) : (
            <>
              <p className={s.infoLine}><b>Lý do:</b> {session.cancelReason || "Nghỉ buổi học"}</p>
              <p className={s.infoLine}>
                <b>Dạy bù:</b>{" "}
                {m ? `${vnDateLabel(m.date)} · ${m.start}–${m.end}${teacherNameOf(teachers, m.teacherId)}` : "Chưa xếp"}
              </p>

              {editingMakeup && (
                <div className={s.formGrid}>
                  <label className={s.field}>
                    Ngày dạy bù
                    <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
                  </label>
                  <label className={s.field}>
                    Khung giờ
                    <select value={form.slot} onChange={(e) => setForm({ ...form, slot: e.target.value })}>
                      {slots.map((x) => <option key={x} value={x}>{x.replace("-", " – ")}</option>)}
                    </select>
                  </label>
                  <label className={s.field}>
                    Giáo viên dạy bù
                    <select value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}>
                      <option value="">Chọn giáo viên</option>
                      {activeTeachers.map((t) => <option key={t.id} value={t.id}>{t.name || "Giáo viên"}</option>)}
                    </select>
                  </label>
                  <label className={s.field}>
                    Ghi chú
                    <input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} maxLength={500} />
                  </label>
                </div>
              )}

              {confirm === "reopen" && (
                <p className={s.notice}>
                  Mở lại buổi học{m ? " sẽ hủy lịch dạy bù liên quan" : ""}{tuition ? " và hủy khoản khấu trừ học phí tháng sau" : ""}. Bấm lần nữa để xác nhận.
                </p>
              )}
              {confirm === "dropMakeup" && <p className={s.notice}>Buổi nghỉ vẫn giữ và có thể xếp dạy bù lại. Bấm lần nữa để xác nhận.</p>}
            </>
          )}
        </div>

        {error && <p className={s.error} role="alert">{error}</p>}
        <div style={{ padding: "0 20px" }}><ClashNotice clash={clash} /></div>

        <footer className={s.dialogFoot}>
          {mode === "cancel" ? (
            <>
              <Button variant="ghost" type="button" onClick={onClose} disabled={busy}>Không</Button>
              <Button type="button" onClick={cancelSession} disabled={busy}>{busy ? "Đang lưu…" : "Cho nghỉ lớp"}</Button>
            </>
          ) : editingMakeup ? (
            <>
              <Button variant="ghost" type="button" onClick={() => setEditingMakeup(false)} disabled={busy}>Quay lại</Button>
              <Button type="button" onClick={saveMakeup} disabled={busy}>{busy ? "Đang lưu…" : clash?.kind === "teacher" ? "Vẫn lưu dù trùng giờ" : "Lưu lịch dạy bù"}</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" type="button" disabled={busy}
                onClick={() => (confirm === "reopen" ? reopen() : setConfirm("reopen"))}>
                {confirm === "reopen" ? "Xác nhận mở lại" : "Mở lại buổi học"}
              </Button>
              {m && (
                <Button variant="ghost" type="button" disabled={busy}
                  onClick={() => (confirm === "dropMakeup" ? dropMakeup() : setConfirm("dropMakeup"))}>
                  {confirm === "dropMakeup" ? "Xác nhận hủy dạy bù" : "Hủy dạy bù"}
                </Button>
              )}
              <Button type="button" disabled={busy} onClick={() => { setConfirm(""); setEditingMakeup(true); }}>
                {m ? "Đổi lịch dạy bù" : "Xếp lịch dạy bù"}
              </Button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}

function teacherNameOf(teachers: Teacher[], id: string | null) {
  const name = id ? teachers.find((t) => t.id === id)?.name : "";
  return name ? ` · ${name}` : "";
}

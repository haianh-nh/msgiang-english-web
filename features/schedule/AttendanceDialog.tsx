"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { apiPost, ApiError } from "@/lib/client/api";
import type { SessionUser } from "@/lib/client/roles";
import { attendanceWindow, buildSavePayload, canEditAttendance, canReopenAttendance, sessionLabel, type DraftRow, type RosterRow } from "./attendance";
import type { AttendanceRecord, WeekSession } from "./week";
import s from "./schedule.module.css";
import { StudyNote } from "@/components/ui/StudyNote";

const STATUSES = [
  ["present", "Có mặt"],
  ["late", "Muộn"],
  ["absent", "Vắng"],
] as const;

type Props = {
  session: WeekSession;
  roster: RosterRow[];
  record: AttendanceRecord | undefined;
  user: SessionUser;
  nowMs: number;
  capacity: number;
  onClose: () => void;
  onSaved: () => void;
  /** Shown to Admin/Quản lí/Lễ tân for a regular lesson without saved attendance. */
  onCancelSession?: () => void;
  onSubstitute?: () => void;
};

function initialDraft(record: AttendanceRecord | undefined): Record<string, DraftRow> {
  const out: Record<string, DraftRow> = {};
  for (const [k, r] of Object.entries(record?.rows || {})) {
    if (r) out[k] = { status: r.status as DraftRow["status"], note: r.note || "" };
  }
  return out;
}

export function AttendanceDialog({ session, roster, record, user, nowMs, capacity, onClose, onSaved, onCancelSession, onSubstitute }: Props) {
  const [draft, setDraft] = useState<Record<string, DraftRow>>(() => initialDraft(record));
  const [forceEdit, setForceEdit] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  const w = attendanceWindow(session, nowMs);
  const editable = canEditAttendance(user, session, record, forceEdit, nowMs);
  const canReopen = !!record?.saved && !editable && canReopenAttendance(user, session, nowMs);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  // Focus once on open; re-running on every render moved focus to "×" while typing.
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busyRef.current && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const setRow = (rowKey: string, patch: DraftRow) => setDraft((d) => ({ ...d, [rowKey]: { ...d[rowKey], ...patch } }));

  async function save() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await apiPost("/api/attendance/save", buildSavePayload(session, roster, draft, capacity));
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không lưu được điểm danh, thử lại.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  let notice = "";
  if (session.cancelled) notice = `Buổi học đã nghỉ: ${session.cancelReason || "Nghỉ buổi học"}`;
  else if (w.isEarly) notice = `Điểm danh mở từ ${session.start} ngày học (giờ Việt Nam).`;
  else if (!editable && record?.saved) notice = canReopen ? "Đã lưu. Bấm “Sửa điểm danh” nếu cần chỉnh." : "Đã lưu và đã khóa.";
  else if (!editable) notice = "Đã quá 23:59 ngày học. Chỉ Admin/Quản lí/Lễ tân được điểm danh bù.";
  else if (!w.open) notice = "Bạn đang điểm danh ngoài giờ (quyền Admin/Quản lí/Lễ tân).";

  const absent = roster.filter((r) => (draft[r.rowKey]?.status || "present") === "absent").length;

  return (
    <div className={s.backdrop} onClick={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="att-title" className={s.dialog} onClick={(e) => e.stopPropagation()}>
        <header className={s.dialogHead}>
          <div>
            <h2 id="att-title">Điểm danh {session.className}</h2>
            <p>{sessionLabel(session)}{session.kind !== "regular" ? ` · ${session.kind === "tutoring" ? "Học kèm" : "Dạy bù"}` : ""}</p>
          </div>
          <button ref={closeRef} type="button" className={s.close} onClick={onClose} disabled={busy} aria-label="Đóng">×</button>
        </header>

        <dl className={s.staff}>
          <div><dt>Giáo viên</dt><dd>{session.teacher || "Chưa phân công"}{session.covered?.teacher ? ` (dạy thay cho ${session.covered.teacher})` : ""}</dd></div>
          <div><dt>Trợ giảng (TA)</dt><dd>{session.ta || "Không có"}{session.covered?.ta ? ` (dạy thay cho ${session.covered.ta})` : ""}</dd></div>
        </dl>

        {notice && <p className={s.notice}>{notice}</p>}

        <ul className={s.roster}>
          {roster.map((r) => {
            const d = draft[r.rowKey] || {};
            const status = d.status || (record?.saved || editable ? "present" : undefined);
            return (
              <li key={r.rowKey} className={s.rosterRow}>
                <div className={s.who}>
                  <b>{r.name}</b>
                  {r.type === "makeup" && <span className={s.makeupTag}>Học bù · {r.sourceClassName || "lớp khác"}</span>}
                  <StudyNote text={r.studyNote} />
                </div>
                <div className={s.statusGroup} role="group" aria-label={`Trạng thái của ${r.name}`}>
                  {STATUSES.map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={s.statusBtn}
                      data-value={value}
                      aria-pressed={status === value}
                      disabled={!editable}
                      onClick={() => setRow(r.rowKey, { status: value })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input
                  className={s.note}
                  placeholder="Ghi chú"
                  value={d.note || ""}
                  disabled={!editable}
                  onChange={(e) => setRow(r.rowKey, { note: e.target.value })}
                />
              </li>
            );
          })}
          {roster.length === 0 && <li className={s.empty}>Lớp chưa có học sinh.</li>}
        </ul>

        {error && <p className={s.error} role="alert">{error}</p>}

        <footer className={s.dialogFoot}>
          <span className={s.summary}>{roster.length} học sinh · {absent} vắng</span>
          {onSubstitute && (
            <Button variant="ghost" type="button" onClick={onSubstitute} disabled={busy}>Dạy thay</Button>
          )}
          {onCancelSession && !record?.saved && (
            <Button variant="ghost" type="button" onClick={onCancelSession} disabled={busy}>Cho nghỉ buổi này</Button>
          )}
          {canReopen && (
            <Button variant="ghost" type="button" onClick={() => setForceEdit(true)}>Sửa điểm danh</Button>
          )}
          {editable && (
            <Button type="button" onClick={save} disabled={busy}>
              {busy ? "Đang lưu…" : record?.saved ? "Lưu lại điểm danh" : "Lưu điểm danh"}
            </Button>
          )}
        </footer>
      </div>
    </div>
  );
}

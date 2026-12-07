"use client";

import { useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { Button, Skeleton } from "@/components/ui";
import { apiPost, ApiError, clashOf, swrFetcher } from "@/lib/client/api";
import { ClashNotice } from "@/components/ui/ClashNotice";
import type { SessionUser } from "@/lib/client/roles";
import { addDaysYmd, vnDateLabel } from "@/lib/client/vn-time";
import type { TeacherLike } from "@/features/overview/derive";
import { buildWeekSessions, vnTime, weekStartOf, type ScheduleData, type WeekClass, type WeekSession } from "@/features/schedule/week";
import type { PendingRow } from "./derive";
import s from "./makeup.module.css";

const DEFAULT_CAPACITY = 15; // only until Cài đặt has loaded; the server enforces the real setting

type Props = { items: PendingRow[]; user: SessionUser; today: string; nowMs: number; onClose: () => void; onDone: (message: string) => void };

const INACTIVE = ["ended", "inactive", "cancelled", "canceled", "deleted", "archived"];

export function PlaceDialog({ items, user, today, nowMs, onClose, onDone }: Props) {
  const [date, setDate] = useState(today);
  const [pick, setPick] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [clash, setClash] = useState<ReturnType<typeof clashOf>>(null);

  const ws = weekStartOf(date || today);
  const classesQ = useSWR<{ classes: WeekClass[]; teachers: TeacherLike[] }>("/api/classes", swrFetcher as any);
  const schedQ = useSWR<ScheduleData & object>(`/api/schedule/state?start=${ws}&end=${addDaysYmd(ws, 7)}`, swrFetcher as any);
  const settingsQ = useSWR<{ settings: { session_capacity?: number } }>("/api/settings", swrFetcher as any);
  const CAPACITY = Math.max(1, Number(settingsQ.data?.settings?.session_capacity) || DEFAULT_CAPACITY);
  const classes = classesQ.data?.classes || [];
  const schedule = schedQ.data;
  const sourceClassIds = new Set(items.map((r) => r.absence.sourceClassId));
  const studentIds = new Set(items.map((r) => r.absence.studentId));

  const options = useMemo(() => {
    if (!classesQ.data || !schedule) return null;
    const plans = (schedule as any).makeupPlans || [];
    return buildWeekSessions({ classes, teachers: classesQ.data.teachers || [], schedule, user, weekStart: ws })
      .filter((x) => x.date === date && !x.cancelled && nowMs < vnTime(x.date, x.start) && !sourceClassIds.has(x.classId))
      .filter((x) => !INACTIVE.includes(String(classes.find((c) => c.id === x.classId)?.status || "active").toLowerCase()))
      .map((x) => {
        const placed = plans.filter((p: any) => p.targetSessionKey === x.key && (p.status || "scheduled") === "scheduled");
        const already = placed.some((p: any) => studentIds.has(p.studentId));
        const total = x.studentCount + placed.length;
        return { x, total, already, full: total + items.length > CAPACITY };
      });
  }, [classesQ.data, schedule, date, nowMs, CAPACITY]); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirm(x: WeekSession) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await apiPost("/api/makeup/plans", {
        targetClassId: x.classId,
        targetSessionKey: x.key,
        items: items.map((r, i) => ({
          id: `mk_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 8)}`,
          absenceId: r.absence.id, studentId: r.absence.studentId, sourceClassId: r.absence.sourceClassId, sourceSessionKey: r.absence.sourceSessionKey || "",
        })),
        cancelPlanIds: [],
      });
      onDone(`Đã xếp ${items.length} học sinh vào ${x.className} (${vnDateLabel(x.date)} ${x.start}).`);
    } catch (e) {
      setClash(clashOf(e));
      setError(e instanceof ApiError ? e.message : "Không xếp được học bù, thử lại.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const chosen = options?.find((o) => o.x.key === pick);

  return (
    <div className={s.backdrop} onClick={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="place-title" className={s.dialog} onClick={(e) => e.stopPropagation()}>
        <header className={s.dialogHead}>
          <div>
            <h2 id="place-title">Xếp học bù</h2>
            <p>{items.map((r) => r.studentName).join(", ")}</p>
          </div>
          <button type="button" className={s.close} onClick={onClose} disabled={busy} aria-label="Đóng">×</button>
        </header>
        <div className={s.body}>
          <label className={s.field}>
            Ngày học bù
            <input type="date" value={date} min={today} onChange={(e) => { setDate(e.target.value); setPick(""); }} />
          </label>
          {!options ? (
            <Skeleton lines={3} />
          ) : options.length === 0 ? (
            <p className={s.muted}>Ngày này không còn buổi nào chưa bắt đầu để xếp (đã trừ lớp gốc của học sinh).</p>
          ) : (
            <ul className={s.optionList} role="radiogroup" aria-label="Chọn buổi học bù">
              {options.map(({ x, total, already, full }) => (
                <li key={x.key}>
                  <label className={s.option} data-disabled={already || full || undefined}>
                    <input type="radio" name="target" value={x.key} checked={pick === x.key} disabled={already || full}
                      onChange={() => setPick(x.key)} />
                    <span className={s.optionMain}>
                      <b>{x.start}–{x.end} · {x.className}</b>
                      <span>{x.teacher || "Chưa có giáo viên"} · {total}/{CAPACITY} HS{already ? " · đã có học sinh này" : full ? " · không đủ chỗ" : ""}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        {error && <p className={s.error} role="alert">{error}</p>}
        <div style={{ padding: "0 20px" }}><ClashNotice clash={clash} /></div>
        <footer className={s.dialogFoot}>
          <Button variant="ghost" type="button" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button type="button" disabled={!chosen || busy} onClick={() => chosen && confirm(chosen.x)}>
            {busy ? "Đang lưu…" : `Xếp ${items.length} học sinh`}
          </Button>
        </footer>
      </div>
    </div>
  );
}

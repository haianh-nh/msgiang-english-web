"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { apiDelete, apiPost, ApiError, swrFetcher } from "@/lib/client/api";
import { canManage } from "@/lib/client/roles";
import { useSession } from "@/lib/client/session";
import type { TeacherLike } from "@/features/overview/derive";
import type { WeekClass } from "@/features/schedule/week";
import { labelOfKey, matches, monthLabel, monthView, pendingRows, type MakeupState, type PendingRow, type PlanRow } from "./derive";
import { PlaceDialog } from "./PlaceDialog";
import { TutoringDialog } from "./TutoringDialog";
import { StudyNote } from "@/components/ui/StudyNote";
import s from "./makeup.module.css";

type Teacher = TeacherLike & { status?: string };

export function MakeupPage({ today, nowMs: fixedNow }: { today: string; nowMs?: number }) {
  const { user } = useSession();
  const manager = canManage(user);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [placing, setPlacing] = useState<PendingRow[] | null>(null);
  const [tutoring, setTutoring] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState("");
  const [flash, setFlash] = useState("");
  const [rowError, setRowError] = useState("");
  const busyRef = useRef(false);
  const [now, setNow] = useState(() => fixedNow ?? Date.now());
  useEffect(() => {
    if (fixedNow !== undefined) return;
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [fixedNow]);

  const monthsQ = useSWR<{ months?: string[] }>("/api/makeup/months", swrFetcher as any);
  const stateQ = useSWR<MakeupState>(`/api/makeup/state?month=${month}`, swrFetcher as any, { keepPreviousData: true });
  const classesQ = useSWR<{ classes: WeekClass[]; teachers: Teacher[] }>("/api/classes", swrFetcher as any);
  const st = stateQ.data;
  const myClassIds = new Set((classesQ.data?.classes || []).map((c) => c.id));

  const months = useMemo(() => {
    const set = new Set([...(monthsQ.data?.months || []), today.slice(0, 7), month]);
    return [...set].filter(Boolean).sort().reverse();
  }, [monthsQ.data, today, month]);

  const view = st ? monthView(st, month) : null;
  const allPending = st ? pendingRows(st) : [];
  const pend = (view?.pending || []).filter((r) => matches(query, r.studentName, r.sourceClassName, r.label, r.absence.reason));
  const active = (view?.active || []).filter((r) => matches(query, r.studentName, r.sourceClassName, r.targetClassName));
  const done = (view?.completed || []).filter((r) => matches(query, r.studentName, r.sourceClassName, r.targetClassName));
  const selectedRows = pend.filter((r) => selected.has(r.absence.id));

  const refresh = (message: string) => {
    setFlash(message);
    setSelected(new Set());
    stateQ.mutate();
    monthsQ.mutate();
  };

  const toggle = (id: string) => setSelected((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  async function cancelPlan(r: PlanRow) {
    if (confirmCancel !== r.plan.id) return setConfirmCancel(r.plan.id);
    if (busyRef.current) return;
    busyRef.current = true;
    setRowError("");
    try {
      await apiDelete(`/api/makeup/plans/${encodeURIComponent(r.plan.id)}`);
      setConfirmCancel("");
      refresh(`Đã hủy lịch học bù của ${r.studentName}. Học sinh quay lại danh sách Chờ xếp.`);
    } catch (e) {
      setRowError(e instanceof ApiError ? e.message : "Không hủy được lịch học bù.");
    } finally {
      busyRef.current = false;
    }
  }

  const canCancel = (r: PlanRow) => manager || (!!r.plan.targetClassId && myClassIds.has(r.plan.targetClassId));

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Học bù</h1>
          <p className={s.sub}>Lượt vắng tính theo tháng của buổi vắng</p>
        </div>
        <div className={s.headActions}>
          <label className={s.monthPick}>
            <span className="sr-only">Tháng</span>
            <select aria-label="Tháng" value={month} onChange={(e) => { setMonth(e.target.value); setSelected(new Set()); setConfirmCancel(""); }}>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          </label>
          {manager && <Button variant="ghost" size="sm" type="button" onClick={() => setTutoring(true)} disabled={!st}>Thêm lớp học kèm</Button>}
          {manager && <Button variant="ghost" size="sm" type="button" onClick={() => setDeleting(true)}>Xóa dữ liệu tháng</Button>}
        </div>
      </header>

      {flash && <p className={s.flash} role="status">{flash}</p>}

      {stateQ.error ? (
        <ErrorState message={"Không tải được dữ liệu học bù: " + (stateQ.error as Error).message} onRetry={() => stateQ.mutate()} />
      ) : !view ? (
        <Skeleton lines={6} />
      ) : (
        <>
          <div className={s.stats}>
            <Stat label="Lượt vắng" value={view.absences} tone="red" />
            <Stat label="Chờ xếp" value={view.pending.length} tone="amber" />
            <Stat label="Đã xếp" value={view.active.length} tone="blue" />
            <Stat label="Đã học bù" value={view.completed.length} tone="green" />
          </div>

          <input className={s.search} value={query} placeholder="Tìm học sinh, lớp…" aria-label="Tìm học sinh" onChange={(e) => setQuery(e.target.value)} />

          <section className={s.section} aria-labelledby="sec-pending">
            <div className={s.sectionHead}>
              <h2 id="sec-pending">Chờ xếp <span>{pend.length}</span></h2>
              <Button size="sm" type="button" disabled={!selectedRows.length} onClick={() => setPlacing(selectedRows)}>
                Xếp {selectedRows.length || ""} học sinh vào buổi
              </Button>
            </div>
            {pend.length === 0 ? <EmptyState text="Không còn học sinh chờ xếp học bù." /> : (
              <ul className={s.list}>
                {pend.map((r) => (
                  <li key={r.absence.id} className={s.row}>
                    <input type="checkbox" aria-label={`Chọn ${r.studentName}`} checked={selected.has(r.absence.id)} onChange={() => toggle(r.absence.id)} />
                    <div className={s.rowMain}>
                      <b>{r.studentName}</b>
                      <StudyNote text={r.studyNote} compact />
                      <span>{r.sourceClassName} · vắng {r.label}{r.absence.reason && r.absence.reason !== "Vắng" ? ` · ${r.absence.reason}` : ""}</span>
                    </div>
                    <Button variant="ghost" size="sm" type="button" onClick={() => setPlacing([r])}>Xếp</Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={s.section} aria-labelledby="sec-active">
            <div className={s.sectionHead}><h2 id="sec-active">Đã xếp <span>{active.length}</span></h2></div>
            {rowError && <p className={s.error} role="alert">{rowError}</p>}
            {active.length === 0 ? <EmptyState text="Chưa có lịch học bù đã xếp." /> : (
              <ul className={s.list}>
                {active.map((r) => (
                  <li key={r.plan.id} className={s.row}>
                    <div className={s.rowMain}>
                      <b>{r.studentName}</b>
                      <StudyNote text={r.studyNote} compact />
                      <span>Học bù {r.targetClassName} · {labelOfKey(r.plan.targetSessionKey)}</span>
                      <span className={s.muted}>Vắng {r.sourceClassName} · {labelOfKey(r.plan.sourceSessionKey)}</span>
                    </div>
                    {canCancel(r) && (
                      <Button variant="ghost" size="sm" type="button" onClick={() => cancelPlan(r)}>
                        {confirmCancel === r.plan.id ? "Xác nhận hủy" : "Hủy"}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={s.section} aria-labelledby="sec-done">
            <div className={s.sectionHead}><h2 id="sec-done">Đã học bù <span>{done.length}</span></h2></div>
            {done.length === 0 ? <EmptyState text="Chưa có học sinh hoàn tất học bù." /> : (
              <ul className={s.list}>
                {done.map((r) => (
                  <li key={r.plan.id} className={s.row}>
                    <div className={s.rowMain}>
                      <b>{r.studentName}</b>
                      <StudyNote text={r.studyNote} compact />
                      <span>Đã học bù {r.targetClassName} · {labelOfKey(r.plan.targetSessionKey)}</span>
                      <span className={s.muted}>Vắng {r.sourceClassName} · {labelOfKey(r.plan.sourceSessionKey)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {placing && (
        <PlaceDialog items={placing} user={user} today={today} nowMs={now}
          onClose={() => setPlacing(null)} onDone={(m) => { setPlacing(null); refresh(m); }} />
      )}
      {tutoring && (
        <TutoringDialog pending={allPending} teachers={classesQ.data?.teachers || []} today={today}
          onClose={() => setTutoring(false)} onDone={(m) => { setTutoring(false); refresh(m); }} />
      )}
      {deleting && (
        <DeleteMonthDialog months={months} initial={month}
          onClose={() => setDeleting(false)}
          onDone={(m, next) => { setDeleting(false); if (next) setMonth(next); refresh(m); }} />
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className={s.stat} data-tone={tone}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function DeleteMonthDialog({ months, initial, onClose, onDone }: { months: string[]; initial: string; onClose: () => void; onDone: (m: string, next?: string) => void }) {
  const [month, setMonth] = useState(initial);
  const [sure, setSure] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run() {
    if (!sure) return setSure(true);
    setBusy(true);
    setError("");
    try {
      const data: any = await apiPost("/api/makeup/months", { month, reason: "Xóa dữ liệu vắng từ giao diện" });
      const next = (data?.months || []).find((m: string) => m !== month);
      onDone(`Đã xóa dữ liệu vắng ${monthLabel(month)}${data?.cancelledPlans ? ` · đã hủy ${data.cancelledPlans} lịch học bù chưa diễn ra` : ""}.`, next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Không xóa được dữ liệu tháng.");
      setBusy(false);
    }
  }
  return (
    <div className={s.backdrop} onClick={() => !busy && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="del-title" className={`${s.dialog} ${s.dialogSmall}`} onClick={(e) => e.stopPropagation()}>
        <header className={s.dialogHead}>
          <div><h2 id="del-title">Xóa dữ liệu vắng theo tháng</h2></div>
          <button type="button" className={s.close} onClick={onClose} disabled={busy} aria-label="Đóng">×</button>
        </header>
        <div className={s.body}>
          <p className={s.warn}>
            Tháng đã xóa không còn hiện ở Học bù và không dùng để xếp học bù nữa. Lịch học bù <b>chưa diễn ra</b> của lượt vắng tháng này sẽ bị hủy. Lịch sử điểm danh và các buổi đã học bù vẫn được giữ.
          </p>
          <label className={s.field}>Tháng cần xóa
            <select value={month} onChange={(e) => { setMonth(e.target.value); setSure(false); }}>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          </label>
          {sure && <p className={s.warn}>Bấm “Xác nhận xóa {monthLabel(month)}” để xóa. Không hoàn tác được trên giao diện.</p>}
        </div>
        {error && <p className={s.error} role="alert">{error}</p>}
        <footer className={s.dialogFoot}>
          <Button variant="ghost" type="button" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button type="button" onClick={run} disabled={busy}>{busy ? "Đang xóa…" : sure ? `Xác nhận xóa ${monthLabel(month)}` : "Xóa dữ liệu tháng"}</Button>
        </footer>
      </div>
    </div>
  );
}

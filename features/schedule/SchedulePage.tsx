"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { Button, ErrorState, Skeleton } from "@/components/ui";
import { swrFetcher } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { addDaysYmd } from "@/lib/client/vn-time";
import type { TeacherLike } from "@/features/overview/derive";
import { buildRoster } from "./attendance";
import { AttendanceDialog } from "./AttendanceDialog";
import { buildWeekSessions, sessionStatus, weekDays, weekStartOf, type ScheduleData, type StatusKey, type WeekClass, type WeekSession } from "./week";
import s from "./schedule.module.css";

const COUNT_ORDER: [StatusKey, string][] = [
  ["done", "Đã dạy"],
  ["live", "Đang dạy"],
  ["todo", "Chưa dạy"],
  ["unattended", "Chưa điểm danh"],
  ["cancelled", "Nghỉ"],
];
const CAPACITY = 15; // same fallback as the old app; only used when adding makeups

function shortDate(ymd: string) {
  const [, m, d] = ymd.split("-");
  return `${d}/${m}`;
}

export function SchedulePage({ today, nowMs: fixedNow }: { today: string; nowMs?: number }) {
  const { user } = useSession();
  const [weekStart, setWeekStart] = useState(() => weekStartOf(today));
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [now, setNow] = useState(() => fixedNow ?? Date.now());
  const [flash, setFlash] = useState("");

  useEffect(() => {
    if (fixedNow !== undefined) return;
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, [fixedNow]);

  const classesQ = useSWR<{ classes: WeekClass[]; teachers: TeacherLike[] }>("/api/classes", swrFetcher as any);
  const scheduleKey = `/api/schedule/state?start=${weekStart}&end=${addDaysYmd(weekStart, 7)}`;
  const scheduleQ = useSWR<ScheduleData & object>(scheduleKey, swrFetcher as any, { keepPreviousData: true });

  const classes = classesQ.data?.classes || [];
  const teachers = classesQ.data?.teachers || [];
  const schedule = scheduleQ.data;
  const ready = !!classesQ.data && !!schedule;

  const sessions = useMemo(
    () => (ready ? buildWeekSessions({ classes, teachers, schedule, user, weekStart }) : []),
    [ready, classes, teachers, schedule, user, weekStart],
  );
  const statusOf = (x: WeekSession) => sessionStatus(x, now, schedule?.attendanceSessions);
  const counts = sessions.reduce<Record<string, number>>((acc, x) => ((acc[statusOf(x).key] = (acc[statusOf(x).key] || 0) + 1), acc), {});
  const days = weekDays(weekStart);
  const open = sessions.find((x) => x.key === openKey) || null;
  const lastDay = days[6].date;

  // Tutoring / makeup sessions get their students from makeup plans, so count the real roster.
  const rosterSize = (x: WeekSession) => (x.kind === "regular" ? x.studentCount : buildRoster(x, classes, schedule).length);

  const card = (x: WeekSession) => {
    const st = statusOf(x);
    const body = (
      <>
        <span className={s.cardTime}>{x.start}–{x.end}</span>
        <span className={s.cardClass}>{x.className}</span>
        {x.teacher && <span className={s.cardMeta}>{x.teacher}</span>}
        <span className={s.cardFoot}>
          <span className={s.pill} data-status={st.key}>{st.label}</span>
          {x.cancelled ? <span className={s.cardMeta}>{x.cancelReason}</span> : <span className={s.cardMeta}>{rosterSize(x)} HS</span>}
        </span>
      </>
    );
    if (x.cancelled) return <div key={x.key} className={s.card} data-status={st.key}>{body}</div>;
    return (
      <button
        key={x.key}
        type="button"
        className={s.card}
        data-status={st.key}
        aria-label={`${x.className} ${x.start}–${x.end}, ${st.label}`}
        onClick={() => setOpenKey(x.key)}
      >
        {body}
      </button>
    );
  };

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Lịch dạy</h1>
          <p className={s.weekLabel}>{shortDate(weekStart)} – {shortDate(lastDay)}/{lastDay.slice(0, 4)}</p>
        </div>
        <div className={s.weekNav}>
          <Button variant="ghost" size="sm" type="button" onClick={() => setWeekStart(addDaysYmd(weekStart, -7))}>‹ Tuần trước</Button>
          <Button variant="ghost" size="sm" type="button" onClick={() => setWeekStart(weekStartOf(today))} disabled={weekStart === weekStartOf(today)}>Tuần này</Button>
          <Button variant="ghost" size="sm" type="button" onClick={() => setWeekStart(addDaysYmd(weekStart, 7))}>Tuần sau ›</Button>
        </div>
      </header>

      {ready && (
        <div className={s.counts}>
          {COUNT_ORDER.map(([k, label]) => (
            <span key={k} className={s.pill} data-status={k}>{label}: {counts[k] || 0}</span>
          ))}
        </div>
      )}

      {flash && <p className={s.flash} role="status">{flash}</p>}

      {classesQ.error || scheduleQ.error ? (
        <ErrorState
          message={"Không tải được lịch: " + ((classesQ.error || scheduleQ.error) as Error).message}
          onRetry={() => { classesQ.mutate(); scheduleQ.mutate(); }}
        />
      ) : !ready ? (
        <Skeleton lines={6} />
      ) : (
        <div className={s.week}>
          {days.map((d) => {
            const list = sessions.filter((x) => x.date === d.date);
            const isToday = d.date === today;
            return (
              <section key={d.date} className={s.day} data-today={isToday || undefined} data-empty={list.length === 0 || undefined}>
                <h2 className={s.dayHead}>
                  {d.label} <span>{shortDate(d.date)}{isToday ? " · Hôm nay" : ""}</span>
                </h2>
                {list.length ? list.map(card) : <p className={s.noLesson}>Không có lớp</p>}
              </section>
            );
          })}
        </div>
      )}

      <p className={s.legacyLink}>
        Cho lớp nghỉ, tạo buổi dạy bù, lớp học kèm: tạm thời dùng <a href="/index-v15.html">giao diện cũ</a>.
      </p>

      {open && (
        <AttendanceDialog
          key={open.key}
          session={open}
          roster={buildRoster(open, classes, schedule)}
          record={schedule?.attendanceSessions?.["att_" + open.key]}
          user={user}
          nowMs={now}
          capacity={CAPACITY}
          onClose={() => setOpenKey(null)}
          onSaved={() => {
            setOpenKey(null);
            setFlash(`Đã lưu điểm danh ${open.className} (${open.start}–${open.end}).`);
            scheduleQ.mutate();
          }}
        />
      )}
    </div>
  );
}

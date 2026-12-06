"use client";

import { useEffect, useMemo, useState } from "react";
import type React from "react";
import useSWR from "swr";
import { Button, ErrorState, Skeleton } from "@/components/ui";
import { swrFetcher } from "@/lib/client/api";
import { useSession } from "@/lib/client/session";
import { addDaysYmd } from "@/lib/client/vn-time";
import type { TeacherLike } from "@/features/overview/derive";
import { buildRoster } from "./attendance";
import { AttendanceDialog } from "./AttendanceDialog";
import { SessionManageDialog } from "./SessionManageDialog";
import { canManage } from "@/lib/client/roles";
import { attendanceSummary, buildWeekSessions, sessionStatus, timeRows, weekDays, weekStartOf, type ScheduleData, type StatusKey, type WeekClass, type WeekSession } from "./week";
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
  const [manage, setManage] = useState<{ key: string; mode: "cancel" | "cancelled" } | null>(null);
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
  const managed = manage ? sessions.find((x) => x.key === manage.key) || null : null;
  const isManager = canManage(user);
  const lastDay = days[6].date;

  // Tutoring / makeup sessions get their students from makeup plans, so count the real roster.
  const rosterSize = (x: WeekSession) => (x.kind === "regular" ? x.studentCount : buildRoster(x, classes, schedule).length);

  const card = (x: WeekSession) => {
    const st = statusOf(x);
    const sum = attendanceSummary(schedule?.attendanceSessions?.["att_" + x.key]);
    const size = rosterSize(x);
    let foot: React.ReactNode;
    if (x.cancelled) {
      foot = (
        <>
          <span className={s.tag} data-tone="muted">Nghỉ</span>
          <span className={s.cardMeta}>{x.makeup ? `Dạy bù ${shortDate(x.makeup.date)} ${x.makeup.start}` : x.cancelReason}</span>
        </>
      );
    } else if (sum) {
      foot = (
        <>
          {sum.absent > 0
            ? <span className={s.tag} data-tone="red">Vắng {sum.absent}</span>
            : <span className={s.tag} data-tone="green">Đủ lớp</span>}
          {sum.late > 0 && <span className={s.tag} data-tone="amber">Muộn {sum.late}</span>}
          <span className={s.cardMeta}>{sum.total - sum.absent}/{sum.total} HS</span>
        </>
      );
    } else if (st.key === "live") {
      foot = <><span className={s.tag} data-tone="amber">Đang dạy</span><span className={s.cardMeta}>{size} HS</span></>;
    } else if (st.key === "unattended") {
      foot = <><span className={s.tag} data-tone="red">Chưa điểm danh</span><span className={s.cardMeta}>{size} HS</span></>;
    } else {
      foot = <span className={s.cardMeta}>{size} HS</span>;
    }
    const body = (
      <>
        <span className={s.cardTime}>{x.start}–{x.end}</span>
        <span className={s.cardTop}>
          <span className={s.cardClass}>{x.className}</span>
          {x.kind !== "regular" && <span className={s.kindTag}>{x.kind === "tutoring" ? "Kèm" : "Bù"}</span>}
        </span>
        {x.teacher && <span className={s.cardMeta}>{x.teacher}</span>}
        <span className={s.cardFoot}>{foot}</span>
      </>
    );
    const absentText = sum?.absent ? `, vắng ${sum.absent}` : "";
    const label = `${x.className} ${x.start}–${x.end}, ${st.label}${absentText}`;
    if (x.cancelled && !isManager) return <div key={x.key} className={s.card} data-status={st.key} aria-label={label}>{body}</div>;
    return (
      <button
        key={x.key}
        type="button"
        className={s.card}
        data-status={st.key}
        aria-label={label}
        onClick={() => (x.cancelled ? setManage({ key: x.key, mode: "cancelled" }) : setOpenKey(x.key))}
      >
        {body}
      </button>
    );
  };

  const rows = timeRows(sessions);
  const weekAbsent = sessions.reduce((n, x) => n + (attendanceSummary(schedule?.attendanceSessions?.["att_" + x.key])?.absent || 0), 0);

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
          <span className={s.pill} data-status="absent">Lượt vắng: {weekAbsent}</span>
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
        <div className={s.week} style={{ "--rows": rows.length } as React.CSSProperties}>
          {rows.map((t, i) => (
            <div key={"l" + t} className={s.rowLine} style={{ "--row": i + 2 } as React.CSSProperties} aria-hidden />
          ))}
          {rows.map((t, i) => (
            <div key={"t" + t} className={s.timeLabel} style={{ "--row": i + 2 } as React.CSSProperties} aria-hidden>{t}</div>
          ))}
          {days.map((d, di) => {
            const list = sessions.filter((x) => x.date === d.date);
            const isToday = d.date === today;
            const col = { "--col": di + 2 } as React.CSSProperties;
            return (
              <section key={d.date} className={s.day} style={col} data-today={isToday || undefined} data-empty={list.length === 0 || undefined}>
                {isToday && <div className={s.todayCol} aria-hidden />}
                <h2 className={s.dayHead}>
                  {d.label} <span>{shortDate(d.date)}{isToday ? " · Hôm nay" : ""}</span>
                </h2>
                {list.length === 0 && <p className={s.noLesson}>Không có lớp</p>}
                {rows.map((t, i) => {
                  const inSlot = list.filter((x) => x.start === t);
                  if (!inSlot.length) return null;
                  return (
                    <div key={t} className={s.slot} style={{ "--row": i + 2 } as React.CSSProperties}>
                      {inSlot.map(card)}
                    </div>
                  );
                })}
              </section>
            );
          })}
        </div>
      )}

      {isManager && (
        <p className={s.legacyLink}>
          Bấm vào buổi học để điểm danh hoặc cho nghỉ; bấm buổi đã nghỉ để xếp dạy bù. Lớp học kèm và xếp học bù: tạm dùng <a href="/index-v15.html">giao diện cũ</a>.
        </p>
      )}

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
          onCancelSession={isManager && open.kind === "regular" ? () => { setOpenKey(null); setManage({ key: open.key, mode: "cancel" }); } : undefined}
          onSaved={() => {
            setOpenKey(null);
            setFlash(`Đã lưu điểm danh ${open.className} (${open.start}–${open.end}).`);
            scheduleQ.mutate();
          }}
        />
      )}

      {managed && manage && (
        <SessionManageDialog
          key={managed.key + manage.mode}
          session={managed}
          mode={manage.mode}
          teachers={teachers as any}
          user={user}
          onClose={() => setManage(null)}
          onDone={(message) => {
            setManage(null);
            setFlash(message);
            scheduleQ.mutate();
          }}
        />
      )}
    </div>
  );
}

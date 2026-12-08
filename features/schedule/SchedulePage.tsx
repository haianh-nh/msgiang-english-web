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
import { SessionManageDialog } from "./SessionManageDialog";
import { SubstituteDialog } from "./SubstituteDialog";
import { TutoringLauncher } from "@/features/makeup/TutoringLauncher";
import { canManage } from "@/lib/client/roles";
import { attendanceSummary, buildWeekSessions, sessionStatus, weekDays, weekStartOf, type ScheduleData, type StatusKey, type WeekClass, type WeekSession } from "./week";
import s from "./schedule.module.css";

// The card's status text; the kind of lesson has its own label (Học kèm, Dạy bù, 1-1).
const STATUS_TEXT: Record<StatusKey, string> = { todo: "Chưa dạy", live: "Đang dạy", done: "Đã dạy", unattended: "Chưa điểm danh", cancelled: "Nghỉ" };
/** One-to-one classes are named "… 1-1" (also "1 kèm 1"). */
export const isOneOnOne = (name: string) => /(^|\s|\()1\s*[-–]\s*1(\b|$)|1\s*kèm\s*1/i.test(name || "");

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
  const [tutoring, setTutoring] = useState(false);
  const [subKey, setSubKey] = useState<string | null>(null);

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

  const summaryOf = (x: WeekSession) => attendanceSummary(schedule?.attendanceSessions?.["att_" + x.key]);
  const weekAbsent = sessions.reduce((n, x) => n + (summaryOf(x)?.absent || 0), 0);

  // Students of other classes placed into a regular lesson.
  const incomingMakeups = (x: WeekSession) =>
    x.kind === "regular" && !x.cancelled
      ? ((schedule as any)?.makeupPlans || []).filter((p: any) => p.targetSessionKey === x.key && (p.status || "scheduled") === "scheduled").length
      : 0;

  const card = (x: WeekSession) => {
    const st = statusOf(x);
    const sum = x.cancelled ? null : summaryOf(x);
    // The class's "Lớp 1-1" box decides; the name is only a fallback for data without the flag.
    const klass = classes.find((c) => c.id === x.classId) as { oneOnOne?: boolean } | undefined;
    const oneOnOne = klass?.oneOnOne ?? isOneOnOne(x.className);
    const substitute = !!x.covered?.teacher || (x.kind === "class_makeup" && !!x.teacherId && x.teacherId !== classes.find((c) => c.id === x.classId)?.teacherId);
    const incoming = incomingMakeups(x);
    const body = (
      <>
        <span className={s.cardTime}>{x.start}–{x.end}</span>
        <span className={s.cardClass}>{x.className}</span>
        {x.teacher && <span className={s.cardMeta}>GV {x.teacher}{substitute ? " (dạy thay)" : ""}</span>}
        {x.ta && <span className={s.cardMeta}>TA {x.ta}{x.covered?.ta ? " (dạy thay)" : ""}</span>}
        <span className={s.cardFoot}>
          {x.kind === "tutoring" && <span className={s.kind} data-kind="tutoring">Học kèm</span>}
          {x.kind === "class_makeup" && <span className={s.kind} data-kind="class_makeup">Dạy bù</span>}
          {oneOnOne && <span className={s.kind} data-kind="one">1-1</span>}
          <span className={s.pill} data-status={st.key}>{STATUS_TEXT[st.key]}</span>
          {x.cancelled ? <span className={s.cardMeta}>{x.cancelReason}</span> : <span className={s.cardMeta}>{rosterSize(x)} HS</span>}
          {sum && sum.absent > 0 && <span className={s.tag} data-tone="red">Vắng {sum.absent}</span>}
          {sum && sum.late > 0 && <span className={s.tag} data-tone="amber">Muộn {sum.late}</span>}
          {incoming > 0 && <span className={s.tag} data-tone="blue">+{incoming} học bù</span>}
        </span>
        {x.cancelled && x.makeup && <span className={s.cardMeta}>Dạy bù {shortDate(x.makeup.date)} {x.makeup.start}</span>}
      </>
    );
    if (x.cancelled && !isManager) return <div key={x.key} className={s.card} data-status={st.key} data-kind={x.kind}>{body}</div>;
    if (x.cancelled) {
      return (
        <button key={x.key} type="button" className={s.card} data-status={st.key} data-kind={x.kind}
          aria-label={`${x.className} ${x.start}–${x.end}, ${st.label}${sum?.absent ? `, vắng ${sum.absent}` : ""}`} onClick={() => setManage({ key: x.key, mode: "cancelled" })}>
          {body}
        </button>
      );
    }
    return (
      <button
        key={x.key}
        type="button"
        className={s.card}
        data-status={st.key}
        data-kind={x.kind}
        aria-label={`${x.className} ${x.start}–${x.end}, ${x.kind === "tutoring" ? "học kèm, " : x.kind === "class_makeup" ? "dạy bù, " : ""}${STATUS_TEXT[st.key]}${sum?.absent ? `, vắng ${sum.absent}` : ""}`}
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
          {isManager && <Button size="sm" type="button" onClick={() => setTutoring(true)}>+ Thêm lớp học kèm</Button>}
        </div>
      </header>

      {ready && (
        <div className={s.counts}>
          {COUNT_ORDER.map(([k, label]) => (
            <span key={k} className={s.pill} data-status={k}>{label}: {counts[k] || 0}</span>
          ))}
          <span className={s.pill} data-status="unattended">Lượt vắng: {weekAbsent}</span>
        </div>
      )}
      {ready && (
        <p className={s.legend} aria-label="Chú thích">
          Viền trái: <i data-status="todo" /> chưa dạy <i data-status="live" /> đang dạy <i data-status="done" /> đã dạy <i data-status="unattended" /> quá giờ chưa điểm danh <i data-status="cancelled" /> nghỉ ·
          Nhãn: <span className={s.kind} data-kind="tutoring">Học kèm</span> <span className={s.kind} data-kind="class_makeup">Dạy bù</span> <span className={s.kind} data-kind="one">1-1</span> <span className={s.tag} data-tone="blue">+n học bù</span>
        </p>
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

      {isManager && (
        <p className={s.legacyLink}>
          Bấm vào buổi học để điểm danh hoặc cho nghỉ; bấm buổi đã nghỉ để xếp dạy bù. Xếp học sinh học bù ở mục <a href="/hoc-bu">Học bù</a>.
        </p>
      )}

      {subKey && sessions.find((x) => x.key === subKey) && (
        <SubstituteDialog session={sessions.find((x) => x.key === subKey)!} staff={teachers as any}
          onClose={() => setSubKey(null)} onDone={(m) => { setSubKey(null); setFlash(m); scheduleQ.mutate(); }} />
      )}
      {tutoring && (
        <TutoringLauncher today={today} onClose={() => setTutoring(false)}
          onDone={(m) => { setTutoring(false); setFlash(m); scheduleQ.mutate(); classesQ.mutate(); }} />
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
          onSubstitute={isManager ? () => { setOpenKey(null); setSubKey(open.key); } : undefined}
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

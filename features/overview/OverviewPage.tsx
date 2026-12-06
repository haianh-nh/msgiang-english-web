"use client";

import useSWR from "swr";
import { Card, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { swrFetcher } from "@/lib/client/api";
import { canAccess, canTuition, ROUTES } from "@/lib/client/roles";
import { useSession } from "@/lib/client/session";
import { addDaysYmd, vnDateLabel } from "@/lib/client/vn-time";
import { classStats, makeupPending, todaySessions, tuitionSummary, type TeacherLike } from "./derive";
import type { ClassLike } from "@/features/schedule/sessions";
import s from "./overview.module.css";

const money = new Intl.NumberFormat("vi-VN");
const KIND_LABEL = { regular: "", class_makeup: "Dạy bù", tutoring: "Học kèm" } as const;

type ClassesRes = { classes: ClassLike[]; teachers: TeacherLike[] };

function useApi<T>(key: string | null) {
  return useSWR<T>(key, swrFetcher as (k: string) => Promise<T>, { revalidateOnFocus: true });
}

function errorText(e: unknown) {
  return "Không tải được: " + (e instanceof Error ? e.message : "lỗi không xác định");
}

export function OverviewPage({ today }: { today: string }) {
  const { user } = useSession();
  const month = today.slice(0, 7);
  const showTuition = canTuition(user);

  const classesQ = useApi<ClassesRes>("/api/classes");
  const scheduleQ = useApi<any>(`/api/schedule/state?start=${today}&end=${addDaysYmd(today, 1)}`);
  const makeupQ = useApi<any>(`/api/makeup/state?month=${month}`);
  const tuitionQ = useApi<any>(showTuition ? `/api/tuition/state?month=${month}` : null);

  const classes = classesQ.data?.classes || [];
  const teachers = classesQ.data?.teachers || [];
  const classesReady = !!classesQ.data;

  const sessions = classesReady ? todaySessions({ classes, teachers, schedule: scheduleQ.data, user, today }) : [];
  const stats = classStats(classes, teachers, user);
  const pending = makeupPending(makeupQ.data, classes, teachers, user);
  const tuition = tuitionSummary(tuitionQ.data);
  const [y, m] = month.split("-");

  return (
    <div className={s.page}>
      <header className={s.hello}>
        <h1>Xin chào, {user.name}</h1>
        <p>{vnDateLabel(today)}</p>
      </header>

      <div className={s.grid}>
        <Card title="Lịch hôm nay" icon="📅" href={ROUTES.schedule.href} more="Mở lịch dạy" className={s.wide}>
          {classesQ.error ? (
            <ErrorState message={errorText(classesQ.error)} onRetry={() => classesQ.mutate()} />
          ) : !classesReady || (!scheduleQ.data && !scheduleQ.error) ? (
            <Skeleton lines={3} />
          ) : sessions.length === 0 ? (
            <EmptyState text="Hôm nay không có lớp" />
          ) : (
            <ul className={s.sessions}>
              {sessions.map((r) => (
                <li key={r.key} className={s.session}>
                  <span className={s.time}>{r.start}–{r.end}</span>
                  <span className={s.className}>{r.className}</span>
                  {r.kind !== "regular" && <span className={s.badgeInfo}>{KIND_LABEL[r.kind]}</span>}
                  {r.attendanceSaved ? <span className={s.badgeDone}>Đã điểm danh</span> : <span className={s.badgeTodo}>Chưa điểm danh</span>}
                </li>
              ))}
            </ul>
          )}
          {scheduleQ.error && classesReady && (
            <ErrorState message={"Thiếu dữ liệu nghỉ/dạy bù: " + (scheduleQ.error as Error).message} onRetry={() => scheduleQ.mutate()} />
          )}
        </Card>

        <Card title="Chờ xếp học bù" icon="🔁" href={ROUTES.makeup.href} more="Xếp lịch">
          {makeupQ.error ? (
            <ErrorState message={errorText(makeupQ.error)} onRetry={() => makeupQ.mutate()} />
          ) : !makeupQ.data || !classesReady ? (
            <Skeleton lines={1} />
          ) : (
            <p className={s.big}>
              <strong>{pending}</strong> <span>lượt vắng chưa xếp bù</span>
            </p>
          )}
        </Card>

        <Card title="Lớp & học sinh" icon="🏫" href={canAccess(user, "classes") ? ROUTES.classes.href : undefined} more="Quản lý lớp">
          {classesQ.error ? (
            <ErrorState message={errorText(classesQ.error)} onRetry={() => classesQ.mutate()} />
          ) : !classesReady ? (
            <Skeleton lines={1} />
          ) : (
            <p className={s.big}>
              <strong>{stats.classCount}</strong> <span>lớp đang học</span> · <strong>{stats.studentCount}</strong> <span>học sinh</span>
            </p>
          )}
        </Card>

        {showTuition && (
          <Card title={`Học phí tháng ${m}/${y}`} icon="💰" href={ROUTES.tuition.href} more="Mở học phí">
            {tuitionQ.error ? (
              <ErrorState message={errorText(tuitionQ.error)} onRetry={() => tuitionQ.mutate()} />
            ) : !tuitionQ.data ? (
              <Skeleton lines={2} />
            ) : (
              <>
                <p className={s.big}>
                  <strong>{tuition.unpaidCount}</strong> <span>học sinh chưa đóng</span>
                </p>
                <p className={s.muted}>
                  Còn thu {money.format(tuition.unpaidAmount)} đ · Đã đóng {tuition.paidCount}/{tuition.dueCount}
                </p>
              </>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

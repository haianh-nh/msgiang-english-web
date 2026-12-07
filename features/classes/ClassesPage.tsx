"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { swrFetcher } from "@/lib/client/api";
import { canManage } from "@/lib/client/roles";
import { useSession } from "@/lib/client/session";
import { matches } from "@/features/makeup/derive";
import { ClassFormDialog } from "./ClassFormDialog";
import { ImportDialog } from "./ImportDialog";
import { groupByGrade, isEnded, isTutoringClass, scheduleLabel, type ClassRow, type Teacher } from "./derive";
import s from "./classes.module.css";

export function ClassesPage({ today }: { today: string }) {
  const { user } = useSession();
  const router = useRouter();
  const manager = canManage(user);
  const [query, setQuery] = useState("");
  const [showEnded, setShowEnded] = useState(false);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const q = useSWR<{ classes: ClassRow[]; teachers: Teacher[] }>("/api/classes", swrFetcher as any);

  const all = (q.data?.classes || []).filter((c) => !isTutoringClass(c));
  const hit = (c: ClassRow) => matches(query, c.name, c.teacher, c.ta, ...(c.students || []).map((x) => x.name));
  const active = all.filter((c) => !isEnded(c) && hit(c));
  const ended = all.filter((c) => isEnded(c) && hit(c));
  const studentCount = all.filter((c) => !isEnded(c)).reduce((n, c) => n + (c.students?.length || 0), 0);
  const matchedStudents = query.trim() ? active.flatMap((c) => (c.students || []).filter((x) => matches(query, x.name)).map((x) => ({ ...x, cls: c }))) : [];

  const card = (c: ClassRow) => (
    <li key={c.id}>
      <Link href={`/lop-hoc/${c.id}`} className={s.classCard} data-ended={isEnded(c) || undefined}>
        <span className={s.className}>{c.name}</span>
        <span className={s.meta}>{c.teacher || "Chưa phân công"}{c.ta ? ` · TA ${c.ta}` : ""}</span>
        <span className={s.meta}>{scheduleLabel(c.time)}</span>
        <span className={s.countPill}>{c.students?.length || 0} học sinh</span>
      </Link>
    </li>
  );

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Lớp học</h1>
          {q.data && <p className={s.sub}>{all.filter((c) => !isEnded(c)).length} lớp đang học · {studentCount} học sinh</p>}
        </div>
        {manager && (
          <div className={s.headActions}>
            <Button variant="ghost" type="button" onClick={() => setImporting(true)}>Nhập từ Excel</Button>
            <Button type="button" onClick={() => setCreating(true)}>+ Tạo lớp</Button>
          </div>
        )}
      </header>

      <input className={s.search} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm lớp, giáo viên hoặc học sinh…" aria-label="Tìm lớp" />

      {q.error ? <ErrorState message={"Không tải được danh sách lớp: " + (q.error as Error).message} onRetry={() => q.mutate()} />
        : !q.data ? <Skeleton lines={6} />
        : (
          <>
            {matchedStudents.length > 0 && (
              <section className={s.section} aria-label="Học sinh tìm thấy">
                <h2 className={s.groupHead}>Học sinh <span>{matchedStudents.length}</span></h2>
                <ul className={s.studentHits}>
                  {matchedStudents.slice(0, 20).map((x) => (
                    <li key={x.id}><Link href={`/lop-hoc/${x.cls.id}`}><b>{x.name}</b> · {x.cls.name}</Link></li>
                  ))}
                </ul>
              </section>
            )}
            {active.length === 0 ? <EmptyState text={query ? "Không có lớp đang học nào khớp." : "Chưa có lớp đang học."} /> : (
              groupByGrade(active).map((g) => (
                <section key={g.grade} className={s.group} aria-label={g.grade}>
                  <h2 className={s.groupHead}>{g.grade} <span>{g.items.length} lớp</span></h2>
                  <ul className={s.cardGrid}>{g.items.map(card)}</ul>
                </section>
              ))
            )}
            {ended.length > 0 && (
              <section className={s.group}>
                <button type="button" className={s.toggle} aria-expanded={showEnded} onClick={() => setShowEnded((v) => !v)}>
                  {showEnded ? "▾" : "▸"} Lớp đã học ({ended.length})
                </button>
                {showEnded && <ul className={s.cardGrid}>{ended.map(card)}</ul>}
              </section>
            )}
          </>
        )}

      {creating && (
        <ClassFormDialog mode="create" teachers={q.data?.teachers || []} today={today}
          onClose={() => setCreating(false)}
          onDone={(_m, id) => { setCreating(false); q.mutate(); if (id) router.push(`/lop-hoc/${id}`); }} />
      )}
      {importing && (
        <ImportDialog onClose={() => { setImporting(false); q.mutate(); }} />
      )}
    </div>
  );
}

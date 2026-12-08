"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { swrFetcher } from "@/lib/client/api";
import { canManage, canTuition } from "@/lib/client/roles";
import { useSession } from "@/lib/client/session";
import { addDaysYmd } from "@/lib/client/vn-time";
import { labelOfKey } from "@/features/makeup/derive";
import { upcomingVersion } from "@/features/schedule/sessions";
import { ClassFormDialog } from "./ClassFormDialog";
import { DeleteClassDialog, EndClassDialog } from "./ClassActionDialogs";
import { AddStudentDialog, DeleteStudentDialog, EditStudentDialog, HistoryDialog, TransferDialog } from "./StudentDialogs";
import { isEnded, scheduleLabel, type ClassRow, type Student, type Teacher } from "./derive";
import { StudyNote } from "@/components/ui/StudyNote";
import { StudyNoteEditor } from "./StudyNoteEditor";
import s from "./classes.module.css";

type Open =
  | { kind: "edit" | "promote" | "end" | "delete" | "add" }
  | { kind: "transfer" | "history" | "removeStudent" | "editStudent"; student: Student }
  | null;

const d = (v?: string) => (v ? v.split("-").reverse().join("/") : "-");

export function ClassDetailPage({ id, today }: { id: string; today: string }) {
  const { user } = useSession();
  const router = useRouter();
  const manager = canManage(user);
  const [open, setOpen] = useState<Open>(null);
  const [flash, setFlash] = useState("");
  const q = useSWR<{ classes: ClassRow[]; teachers: Teacher[] }>("/api/classes", swrFetcher as any);
  const upcoming = useSWR<any>(`/api/schedule/state?start=${today}&end=${addDaysYmd(today, 14)}`, swrFetcher as any);

  const cls = q.data?.classes.find((c) => c.id === id);
  const locked = !cls || isEnded(cls);
  const canEdit = manager && !locked;
  const makeups = ((upcoming.data?.makeupPlans || []) as any[])
    .filter((p) => p.targetClassId === id && (p.status || "scheduled") === "scheduled")
    .sort((a, b) => String(a.targetSessionKey).split("|")[1].localeCompare(String(b.targetSessionKey).split("|")[1]));
  const nameOf = (sid: string) => upcoming.data?.makeupStudents?.[sid]?.name || "Học sinh";
  const fromOf = (sid: string, cid: string) => upcoming.data?.makeupStudents?.[sid]?.className || q.data?.classes.find((c) => c.id === cid)?.name || "";

  const done = (message: string) => { setOpen(null); setFlash(message); q.mutate(); upcoming.mutate(); };
  const onStudyNote = (name: string, text: string) => { setFlash(text ? `Đã lưu tình trạng học của ${name}.` : `Đã xóa tình trạng học của ${name}.`); q.mutate(); };

  if (q.error) return <ErrorState message={"Không tải được lớp: " + (q.error as Error).message} onRetry={() => q.mutate()} />;
  if (!q.data) return <Skeleton lines={8} />;
  if (!cls) {
    return (
      <div className={s.page}>
        <Link href="/lop-hoc" className={s.back}>‹ Lớp học</Link>
        <EmptyState text="Không tìm thấy lớp này (có thể đã bị xóa)." />
      </div>
    );
  }
  // Stable order: the database returns recently edited rows last.
  const students = [...(cls.students || [])].sort((a, b) => a.name.localeCompare(b.name, "vi"));

  return (
    <div className={s.page}>
      <Link href="/lop-hoc" className={s.back}>‹ Lớp học</Link>
      <header className={s.head}>
        <div>
          <h1>{cls.name} {locked && <span className={s.tag} data-tone="muted">Đã kết thúc</span>}</h1>
          <p className={s.sub}>{scheduleLabel(cls.time)}</p>
          {(() => {
            const next = upcomingVersion(cls, today);
            return next ? <p className={s.sub}><b>Từ {next.from.split("-").reverse().join("/")}:</b> {scheduleLabel(next.time)}</p> : null;
          })()}
        </div>
        {canEdit && (
          <div className={s.headActions}>
            <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "edit" })}>Sửa lớp</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "promote" })}>Chuyển cả lớp</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "end" })}>Kết thúc lớp</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "delete" })}>Xóa lớp</Button>
          </div>
        )}
      </header>

      {flash && <p className={s.flash} role="status">{flash}</p>}
      {locked && <p className={s.locked}>Lớp đã kết thúc. Dữ liệu được khóa để giữ lịch sử, không chỉnh sửa được.</p>}

      <section className={s.infoGrid} aria-label="Thông tin lớp">
        <div><span>Giáo viên</span><b>{cls.teacher || "Chưa phân công"}</b></div>
        <div><span>TA</span><b>{cls.ta || "-"}</b></div>
        <div><span>Ngày bắt đầu</span><b>{d(cls.startDate)}</b></div>
        <div><span>Ngày kết thúc</span><b>{d(cls.endDate)}</b></div>
        {cls.note && !cls.note.startsWith("__") && <div className={s.full}><span>Ghi chú</span><b>{cls.note}</b></div>}
      </section>

      <section className={s.section} aria-labelledby="sec-students">
        <div className={s.sectionHead}>
          <h2 id="sec-students">Học sinh <span>{students.length}</span></h2>
          {canEdit && <Button size="sm" type="button" onClick={() => setOpen({ kind: "add" })}>+ Thêm học sinh</Button>}
        </div>
        {students.length === 0 ? <EmptyState text="Lớp chưa có học sinh." /> : (
          <ol className={s.studentList}>
            {students.map((st) => (
              <li key={st.id}>
                <div className={s.studentMain}>
                  <b>{st.name}</b>
                  <span>{[st.parentName, st.parentPhone, st.contactInfo].filter(Boolean).join(" · ") || "Chưa có liên hệ"}</span>
                  {st.note && <span className={s.muted}>{st.note}</span>}
                  {locked ? <StudyNote text={st.studyNote} /> : <StudyNoteEditor studentId={st.id} studentName={st.name} value={st.studyNote} onSaved={(t) => onStudyNote(st.name, t)} />}
                </div>
                {manager && (
                  <div className={s.rowActions}>
                    {canEdit && <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "editStudent", student: st })}>Sửa</Button>}
                    {canEdit && <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "transfer", student: st })}>Chuyển lớp</Button>}
                    <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "history", student: st })}>Lịch sử</Button>
                    {canEdit && <Button variant="ghost" size="sm" type="button" onClick={() => setOpen({ kind: "removeStudent", student: st })}>Xóa</Button>}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className={s.section} aria-labelledby="sec-makeup">
        <div className={s.sectionHead}><h2 id="sec-makeup">Học bù vào lớp (14 ngày tới) <span>{makeups.length}</span></h2></div>
        {!upcoming.data ? <Skeleton lines={2} /> : makeups.length === 0 ? <EmptyState text="Không có học sinh lớp khác học bù vào lớp này trong 14 ngày tới." /> : (
          <ul className={s.studentList}>
            {makeups.map((p) => (
              <li key={p.id}>
                <div className={s.studentMain}>
                  <b>{nameOf(p.studentId)}</b>
                  <span>{labelOfKey(p.targetSessionKey)} · từ lớp {fromOf(p.studentId, p.sourceClassId)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {open?.kind === "edit" && <ClassFormDialog mode="edit" source={cls} teachers={q.data.teachers} today={today} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === "promote" && (
        <ClassFormDialog mode="promote" source={cls} teachers={q.data.teachers} today={today} onClose={() => setOpen(null)}
          onDone={(m, newId) => { done(m); if (newId) router.push(`/lop-hoc/${newId}`); }} />
      )}
      {open?.kind === "end" && <EndClassDialog cls={cls} today={today} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === "delete" && <DeleteClassDialog cls={cls} onClose={() => setOpen(null)} onDone={() => { setOpen(null); q.mutate(); router.push("/lop-hoc"); }} />}
      {open?.kind === "add" && <AddStudentDialog cls={cls} tuition={canTuition(user)} today={today} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === "transfer" && <TransferDialog cls={cls} student={open.student} classes={q.data.classes} today={today} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === "editStudent" && <EditStudentDialog student={open.student} onClose={() => setOpen(null)} onDone={done} />}
      {open?.kind === "history" && <HistoryDialog student={open.student} onClose={() => setOpen(null)} />}
      {open?.kind === "removeStudent" && <DeleteStudentDialog cls={cls} student={open.student} onClose={() => setOpen(null)} onDone={done} />}
    </div>
  );
}

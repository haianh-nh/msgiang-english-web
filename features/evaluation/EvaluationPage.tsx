"use client";

import { useEffect, useMemo, useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { Dialog, Field, dangerClass, noticeClass } from "@/components/ui/Dialog";
import { apiPost, swrFetcher } from "@/lib/client/api";
import { useAction } from "@/lib/client/use-action";
import { matches } from "@/features/makeup/derive";
import { scheduleLabel, type ClassRow } from "@/features/classes/derive";
import { monthLabel } from "@/features/tuition/derive";
import { average, blankEvaluation, canPublish, classesForMonth, classStats, fullScores, SKILLS, TEXT_FIELDS, type Evaluation, type SkillKey } from "./derive";
import { copyImage, drawEvaluationImage } from "./image";
import { StudyNote } from "@/components/ui/StudyNote";
import { saveStudyNote } from "@/lib/client/study-note";
import { STUDY_NOTE_MAX } from "@/lib/study-note";
import s from "./evaluation.module.css";

const addMonth = (m: string, n: number) => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

const PLACEHOLDER: Record<(typeof TEXT_FIELDS)[number][0], string> = {
  comment: "Nhận xét chung về con trong tháng: thái độ, tiến bộ, kết quả…",
  strengths: "Con làm tốt điều gì?",
  improvements: "Con cần cố gắng thêm ở đâu?",
  suggestion: "Phụ huynh có thể hỗ trợ con ở nhà thế nào?",
};

type Target = { studentId: string; studentName: string; cls: ClassRow; studyNote?: string };

export function EvaluationPage({ today }: { today: string }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const [openClass, setOpenClass] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Target | null>(null);
  const [imageOf, setImageOf] = useState<Target | null>(null);
  const [flash, setFlash] = useState("");

  const classesQ = useSWR<{ classes: ClassRow[] }>("/api/classes", swrFetcher as any);
  const evalQ = useSWR<{ items: Evaluation[] }>(`/api/evaluations?month=${month}`, swrFetcher as any, { keepPreviousData: true });
  const byStudent = useMemo(() => new Map((evalQ.data?.items || []).filter((e) => e.monthKey === month).map((e) => [e.studentId, e])), [evalQ.data, month]);
  const classes = classesForMonth(classesQ.data?.classes || [], month);
  const ready = !!classesQ.data && !!evalQ.data;
  const current = openClass ?? classes[0]?.id ?? null;
  const searching = q.trim().length > 0;

  const row = (cls: ClassRow, st: { id: string; name: string; studyNote?: string }) => {
    const ev = byStudent.get(st.id);
    const target = { studentId: st.id, studentName: st.name, cls, studyNote: st.studyNote || "" };
    return (
      <li key={st.id} className={s.row} aria-label={st.name}>
        <div className={s.who}>
          <b>{st.name}</b>
          {searching && <small>{cls.name}</small>}
          <StudyNote text={st.studyNote} />
        </div>
        <span className={s.score} data-level={ev ? (average(ev.scores) >= 4 ? "high" : average(ev.scores) >= 3 ? "mid" : "low") : undefined}>
          {ev ? `${average(ev.scores).toFixed(1)}/5` : "Chưa đánh giá"}
        </span>
        <span className={s.tag} data-tone={ev?.status === "published" ? "green" : ev ? "amber" : "muted"}>
          {ev?.status === "published" ? "Đã gửi" : ev ? "Nháp" : "—"}
        </span>
        <span className={s.actions}>
          {ev && <Button variant="ghost" size="sm" type="button" onClick={() => setImageOf(target)}>Tạo ảnh</Button>}
          <Button size="sm" type="button" onClick={() => setEditing(target)}>{ev ? "Sửa" : "Đánh giá"}</Button>
        </span>
      </li>
    );
  };

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Đánh giá học sinh</h1>
          <p className={s.sub}>Chấm 7 kỹ năng theo thang 1–5 và viết nhận xét hằng tháng; tạo ảnh để gửi phụ huynh.</p>
        </div>
        <div className={s.monthNav}>
          <Button variant="ghost" size="sm" type="button" onClick={() => setMonth(addMonth(month, -1))} aria-label="Tháng trước">‹</Button>
          <input type="month" aria-label="Tháng" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          <Button variant="ghost" size="sm" type="button" onClick={() => setMonth(addMonth(month, 1))} aria-label="Tháng sau">›</Button>
        </div>
      </header>

      {flash && <p className={s.flash} role="status">{flash}</p>}
      <input className={s.search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm học sinh…" aria-label="Tìm học sinh" />

      {classesQ.error || evalQ.error ? (
        <ErrorState message={"Không tải được đánh giá: " + ((classesQ.error || evalQ.error) as Error).message} onRetry={() => { classesQ.mutate(); evalQ.mutate(); }} />
      ) : !ready ? <Skeleton lines={6} /> : classes.length === 0 ? <EmptyState text={`Không có lớp nào trong ${monthLabel(month).toLowerCase()}.`} /> : searching ? (
        <section className={s.group} aria-label="Kết quả tìm">
          <ul className={s.list}>
            {classes.flatMap((c) => (c.students || []).filter((st) => matches(q, st.name)).map((st) => row(c, st)))}
          </ul>
        </section>
      ) : classes.map((c) => {
        const st = classStats(c.students || [], byStudent);
        const open = current === c.id;
        return (
          <section key={c.id} className={s.group} aria-label={c.name}>
            <button type="button" className={s.groupHead} aria-expanded={open} onClick={() => setOpenClass(open ? "" : c.id)}>
              <span className={s.groupTitle}>{open ? "▾" : "▸"} {c.name}<small>{c.teacher || "Chưa phân công"} · {scheduleLabel(c.time)}</small></span>
              <span className={s.groupStats}>
                <span className={s.tag} data-tone="muted">Đã đánh giá {st.evaluated}/{st.total}</span>
                <span className={s.tag} data-tone="green">Đã gửi {st.published}</span>
                {st.evaluated > 0 && <span className={s.tag} data-tone="blue">TB {st.avg.toFixed(1)}/5</span>}
              </span>
            </button>
            {open && <ul className={s.list}>{[...(c.students || [])].sort((a, b) => a.name.localeCompare(b.name, "vi")).map((stu) => row(c, stu))}</ul>}
          </section>
        );
      })}

      {editing && (
        <EvaluationDialog key={editing.studentId + month} target={editing} month={month} existing={byStudent.get(editing.studentId)}
          onClose={() => setEditing(null)}
          onSaved={(msg) => { setEditing(null); setFlash(msg); evalQ.mutate(); classesQ.mutate(); }} />
      )}
      {imageOf && byStudent.get(imageOf.studentId) && (
        <ImageDialog target={imageOf} month={month} ev={byStudent.get(imageOf.studentId)!} onClose={() => setImageOf(null)} />
      )}
    </div>
  );
}

function EvaluationDialog({ target, month, existing, onClose, onSaved }: { target: Target; month: string; existing?: Evaluation; onClose: () => void; onSaved: (m: string) => void }) {
  const start = existing ? { ...existing, scores: fullScores(existing.scores) } : blankEvaluation(target.studentId, month, target.cls.id);
  const [ev, setEv] = useState<Evaluation>(start);
  const [note, setNote] = useState(target.studyNote || "");
  const [dirty, setDirty] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const act = useAction();
  const scores = fullScores(ev.scores);

  const setScore = (k: SkillKey, n: number) => { setEv({ ...ev, scores: { ...scores, [k]: n } }); setDirty(true); };
  const setText = (k: (typeof TEXT_FIELDS)[number][0], v: string) => { setEv({ ...ev, [k]: v }); setDirty(true); };
  const close = () => (dirty && !confirmClose ? setConfirmClose(true) : onClose());

  async function save(status: "draft" | "published") {
    if (status === "published" && !canPublish(ev)) return act.setError("Viết nhận xét tổng quan trước khi gửi phụ huynh.");
    const ok = await act.run(async () => {
      // Tình trạng học is the teacher's own note: saved on the student, never part of the evaluation.
      if (note.trim() !== (target.studyNote || "").trim()) await saveStudyNote(target.studentId, note);
      await apiPost("/api/evaluations", {
        studentId: target.studentId, monthKey: month, status, scores,
        comment: ev.comment.trim(), strengths: ev.strengths.trim(), improvements: ev.improvements.trim(), suggestion: ev.suggestion.trim(),
      });
    }, "Không lưu được đánh giá.");
    if (ok) onSaved(status === "published" ? `Đã đánh dấu gửi đánh giá của ${target.studentName}.` : `Đã lưu nháp đánh giá của ${target.studentName}.`);
  }

  return (
    <Dialog title={`Đánh giá ${target.studentName}`} subtitle={`${target.cls.name} · ${monthLabel(month)} · ${existing?.status === "published" ? "Đã gửi" : existing ? "Nháp" : "Chưa đánh giá"}`}
      onClose={close} busy={act.busy} error={act.error} size="xl"
      footer={<>
        <Button variant="ghost" type="button" onClick={close} disabled={act.busy}>{confirmClose ? "Bỏ thay đổi" : "Đóng"}</Button>
        <Button variant="ghost" type="button" onClick={() => save("draft")} disabled={act.busy}>Lưu nháp</Button>
        <Button type="button" onClick={() => save("published")} disabled={act.busy}>{act.busy ? "Đang lưu…" : "Lưu và đánh dấu đã gửi"}</Button>
      </>}>
      {confirmClose && <p className={noticeClass}>Có thay đổi chưa lưu. Bấm “Bỏ thay đổi” để đóng mà không lưu.</p>}
      {existing?.status === "published" && dirty && <p className={noticeClass}>Đánh giá này đã gửi. Lưu nháp sẽ chuyển về trạng thái Nháp.</p>}
      <div className={s.editor}>
        <div className={s.scorePanel}>
          <div className={s.avg}>
            <span>Trung bình</span>
            <b>{average(scores).toFixed(1)}<small>/5</small></b>
            <span className={s.meter} aria-hidden><span style={{ width: `${(average(scores) / 5) * 100}%` }} /></span>
          </div>
          {SKILLS.map(([k, label]) => (
            <div key={k} className={s.scoreRow} role="radiogroup" aria-label={label}>
              <span>{label}</span>
              <span className={s.scoreBtns}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={scores[k] === n} aria-label={`${label} ${n}`} onClick={() => setScore(k, n)}>{n}</button>
                ))}
              </span>
            </div>
          ))}
          <p className={s.hint}>1 là cần hỗ trợ thêm, 5 là rất tốt</p>
        </div>
        <div className={s.texts}>
          <div className={s.studyNote}>
            <Field label="Tình trạng học (chỉ giáo viên xem, không in vào ảnh)">
              <input value={note} maxLength={STUDY_NOTE_MAX} placeholder="VD: Học tốt, yếu phần đọc" onChange={(e) => { setNote(e.target.value); setDirty(true); }} />
            </Field>
          </div>
          {TEXT_FIELDS.map(([k, label]) => (
            <div key={k} className={s.textBox} data-field={k}>
              <Field label={k === "comment" ? `${label} (bắt buộc khi gửi)` : label}>
                <textarea rows={k === "comment" ? 7 : 5} maxLength={1200} value={ev[k]} onChange={(e) => setText(k, e.target.value)}
                  placeholder={PLACEHOLDER[k]} />
              </Field>
              <small className={s.count} aria-hidden>{ev[k].length}/1200</small>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  );
}

function ImageDialog({ target, month, ev, onClose }: { target: Target; month: string; ev: Evaluation; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    drawEvaluationImage(ev, target.studentName, target.cls.name, monthLabel(month))
      .then((u) => live && setUrl(u)).catch(() => live && setUrl(""));
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- drawn once when the popup opens
  const [copyMsg, setCopyMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function copy() {
    const r = await copyImage(url);
    setCopyMsg(r === "ok"
      ? { ok: true, text: "Đã sao chép ảnh. Mở Zalo, bấm vào ô chat rồi dán (Ctrl+V, hoặc nhấn giữ → Dán trên điện thoại)." }
      : { ok: false, text: r === "unsupported" ? "Trình duyệt này không cho sao chép ảnh. Hãy bấm Tải ảnh PNG rồi gửi file." : "Không sao chép được ảnh. Thử lại, hoặc bấm Tải ảnh PNG." });
  }
  const fileName = `danh-gia-${target.studentName.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").replace(/[^\w]+/g, "-")}-${month}.png`;
  return (
    <Dialog title={`Ảnh đánh giá · ${target.studentName}`} subtitle={monthLabel(month)} onClose={onClose} size="lg"
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose}>Đóng</Button>
        {url && <Button variant="ghost" type="button" onClick={copy}>Sao chép ảnh</Button>}
        {url && <a className={s.download} href={url} download={fileName}>Tải ảnh PNG</a>}
      </>}>
      {url === null ? <p>Đang tạo ảnh…</p>
        : url ? <img className={s.preview} src={url} alt={`Ảnh đánh giá ${target.studentName}`} /> : <p className={dangerClass}>Trình duyệt không tạo được ảnh.</p>}
      {copyMsg && <p className={copyMsg.ok ? s.copied : dangerClass} role="status">{copyMsg.text}</p>}
      <p className={s.hint}>Sao chép rồi dán thẳng vào Zalo, hoặc tải ảnh về rồi gửi phụ huynh. Ảnh dọc cho dễ xem trên điện thoại; nhận xét dài sẽ tự thu nhỏ chữ, mục nào để trống thì không hiện.</p>
    </Dialog>
  );
}

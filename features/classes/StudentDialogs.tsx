"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { Button, Skeleton } from "@/components/ui";
import { Dialog, Field, dangerClass, formGridClass, noticeClass } from "@/components/ui/Dialog";
import { apiDelete, apiGet, apiPatch, apiPost, ApiError, swrFetcher } from "@/lib/client/api";
import { useAction } from "@/lib/client/use-action";
import { labelOfKey, monthLabel } from "@/features/makeup/derive";
import { sortByGrade, isEnded, isTutoringClass, type ClassRow, type Student } from "./derive";
import s from "./classes.module.css";

const money = new Intl.NumberFormat("vi-VN");
const nextMonthOf = (ymd: string) => {
  const [y, m] = ymd.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

type Preview = {
  sourceMonth?: string; targetMonth?: string; minimumTargetMonth?: string; sessionCount?: number; unitPrice?: number; amount?: number;
  firstSessionKey?: string; sessions?: { sessionKey: string }[]; availableSessions?: { sessionKey: string }[];
};

export function AddStudentDialog({ cls, tuition, today, onClose, onDone }: { cls: ClassRow; tuition: boolean; today: string; onClose: () => void; onDone: (m: string) => void }) {
  const [f, setF] = useState({ name: "", parentName: "", parentPhone: "", contact: "", note: "" });
  const [charge, setCharge] = useState(true);
  const [startDate, setStartDate] = useState(today);
  const [targetMonth, setTargetMonth] = useState(nextMonthOf(today));
  const [first, setFirst] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [pvError, setPvError] = useState("");
  const [pvLoading, setPvLoading] = useState(false);
  const seq = useRef(0);
  const act = useAction();

  useEffect(() => {
    if (!tuition || !charge) return;
    const n = ++seq.current;
    setPvLoading(true);
    setPvError("");
    const qs = new URLSearchParams({ classId: cls.id, startDate, targetMonth });
    if (first) qs.set("firstSessionKey", first);
    apiGet<{ preview: Preview }>(`/api/tuition/enrollment-preview?${qs}`)
      .then((d) => {
        if (n !== seq.current) return;
        setPreview(d.preview || null);
        if (d.preview?.targetMonth && d.preview.targetMonth !== targetMonth) setTargetMonth(d.preview.targetMonth);
      })
      .catch((e) => { if (n === seq.current) { setPreview(null); setPvError(e instanceof ApiError ? e.message : "Không tính được học phí phát sinh."); } })
      .finally(() => { if (n === seq.current) setPvLoading(false); });
  }, [tuition, charge, cls.id, startDate, targetMonth, first]);

  const sessions = preview?.sessions || [];
  const canSave = !tuition || !charge || (!!preview?.sessionCount && !pvLoading);

  async function submit() {
    if (!f.name.trim()) return act.setError("Nhập tên học sinh.");
    if (tuition && charge && !preview?.firstSessionKey) return act.setError("Chọn buổi đầu tiên tính học phí.");
    let msg = "";
    const ok = await act.run(async () => {
      const data: any = await apiPost(`/api/classes/${encodeURIComponent(cls.id)}/students`, {
        name: f.name.trim(), parentName: f.parentName.trim(), parentPhone: f.parentPhone.replace(/[^\d+]/g, ""), contact: f.contact.trim(), note: f.note.trim(),
        tuitionEnrollment: tuition ? { enabled: charge, startDate, targetMonth, firstSessionKey: preview?.firstSessionKey || first } : null,
      });
      const pv = data?.tuitionPreview;
      msg = !tuition
        ? `Đã thêm ${f.name.trim()} vào ${cls.name}.`
        : data?.tuitionAdjustment && pv
          ? `Đã thêm ${f.name.trim()} vào ${cls.name}. Khoản phát sinh ${pv.sessionCount} buổi (${money.format(Number(pv.amount || 0))}đ) thu trong ${monthLabel(pv.targetMonth)}.`
          : `Đã thêm ${f.name.trim()} vào ${cls.name}. Học phí bắt đầu tính từ ${monthLabel(data?.student?.tuitionRegularStartMonth || targetMonth)}.`;
    }, "Không thêm được học sinh, thử lại.");
    if (ok) onDone(msg);
  }

  return (
    <Dialog title={`Thêm học sinh vào ${cls.name}`} onClose={onClose} busy={act.busy} error={act.error}
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={submit} disabled={act.busy || !canSave}>{act.busy ? "Đang thêm…" : "Thêm học sinh"}</Button>
      </>}>
      <div className={formGridClass}>
        <Field label="Họ tên học sinh"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="VD: Minh Anh - Mia" maxLength={120} /></Field>
        <Field label="Phụ huynh / người liên hệ"><input value={f.parentName} onChange={(e) => setF({ ...f, parentName: e.target.value })} placeholder="VD: Mẹ Minh Anh" maxLength={120} /></Field>
        <Field label="Số điện thoại"><input type="tel" inputMode="tel" value={f.parentPhone} onChange={(e) => setF({ ...f, parentPhone: e.target.value })} placeholder="VD: 0987654321" maxLength={20} /></Field>
        <Field label="Liên hệ khác"><input value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} placeholder="VD: Zalo mẹ / bố" maxLength={200} /></Field>
        <Field label="Ghi chú" full><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="VD: mới đăng ký" maxLength={500} /></Field>
      </div>
      {tuition && (
        <fieldset className={s.scheduleBox}>
          <legend>Học phí</legend>
          <label className={s.checkLine}>
            <input type="checkbox" checked={charge} onChange={(e) => setCharge(e.target.checked)} />
            <span><b>Tính học phí các buổi còn lại của tháng này</b><small>Tạo một khoản phát sinh và đưa vào hóa đơn tháng sau.</small></span>
          </label>
          {charge ? (
            <>
              <div className={formGridClass}>
                <Field label="Ngày bắt đầu học"><input type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); setFirst(""); if (e.target.value) setTargetMonth(nextMonthOf(e.target.value)); }} /></Field>
                <Field label="Tháng thu khoản phát sinh"><input type="month" value={targetMonth} min={preview?.minimumTargetMonth || ""} onChange={(e) => setTargetMonth(e.target.value)} /></Field>
                <Field label="Buổi đầu tiên tính học phí" full>
                  <select value={preview?.firstSessionKey || ""} disabled={!preview?.availableSessions?.length} onChange={(e) => setFirst(e.target.value)}>
                    {(preview?.availableSessions || []).map((x) => <option key={x.sessionKey} value={x.sessionKey}>{labelOfKey(x.sessionKey)}</option>)}
                    {!preview?.availableSessions?.length && <option value="">Không còn buổi học hợp lệ</option>}
                  </select>
                </Field>
              </div>
              {pvLoading ? <Skeleton lines={2} /> : pvError ? <p className={dangerClass}>{pvError}</p> : preview && (sessions.length ? (
                <div className={s.previewBox}>
                  <div><span>Tháng phát sinh</span><b>{monthLabel(preview.sourceMonth || "")}</b></div>
                  <div><span>Số buổi còn lại</span><b>{preview.sessionCount} buổi</b></div>
                  <div><span>Đơn giá</span><b>{money.format(Number(preview.unitPrice || 0))}đ</b></div>
                  <div><span>Khoản phát sinh</span><b>{money.format(Number(preview.amount || 0))}đ</b></div>
                  <p>Thu trong {monthLabel(preview.targetMonth || "")}. Các buổi trung tâm cho nghỉ không được tính.</p>
                </div>
              ) : <p className={dangerClass}>Không còn buổi học hợp lệ trong tháng. Chọn ngày khác hoặc bỏ tick tính học phí.</p>)}
            </>
          ) : (
            <p className={noticeClass}>Không thu phần còn lại của tháng này. Học phí thường bắt đầu từ tháng kế tiếp.</p>
          )}
        </fieldset>
      )}
    </Dialog>
  );
}

type HistoryRow = { className?: string; startDate?: string; endDate?: string; reason?: string; status?: string };
function History({ studentId }: { studentId: string }) {
  const q = useSWR<{ history?: HistoryRow[] }>(`/api/students/${encodeURIComponent(studentId)}/transfer`, swrFetcher as any);
  if (q.error) return <p className={dangerClass}>{(q.error as Error).message}</p>;
  if (!q.data) return <Skeleton lines={2} />;
  const rows = q.data.history || [];
  if (!rows.length) return <p className={s.muted}>Không có lịch sử chuyển lớp.</p>;
  const d = (v?: string) => (v ? v.split("-").reverse().join("/") : "");
  return (
    <ul className={s.historyList}>
      {rows.map((r, i) => (
        <li key={i}>
          <div><b>{r.className || "Lớp"}</b><span>{d(r.startDate) || "-"} → {d(r.endDate) || "Hiện tại"}{r.reason ? ` · ${r.reason}` : ""}</span></div>
          <span className={s.tag} data-tone={r.status === "active" ? "green" : "muted"}>{r.status === "active" ? "Đang học" : "Đã chuyển"}</span>
        </li>
      ))}
    </ul>
  );
}

export function HistoryDialog({ student, onClose }: { student: Student; onClose: () => void }) {
  return (
    <Dialog title={`Lịch sử lớp · ${student.name}`} onClose={onClose} size="sm"
      footer={<Button variant="ghost" type="button" onClick={onClose}>Đóng</Button>}>
      <History studentId={student.id} />
    </Dialog>
  );
}

export function TransferDialog({ cls, student, classes, today, onClose, onDone }: { cls: ClassRow; student: Student; classes: ClassRow[]; today: string; onClose: () => void; onDone: (m: string) => void }) {
  const targets = sortByGrade(classes.filter((c) => c.id !== cls.id && !isEnded(c) && !isTutoringClass(c)));
  const [target, setTarget] = useState(targets[0]?.id || "");
  const [date, setDate] = useState(today);
  const [reason, setReason] = useState("");
  const requestId = useRef(`student-transfer:${student.id}:${Date.now()}:${Math.random().toString(36).slice(2)}`);
  const act = useAction();
  async function submit() {
    if (!target) return act.setError("Chọn lớp chuyển đến.");
    const name = targets.find((c) => c.id === target)?.name || "";
    const ok = await act.run(() => apiPost(`/api/students/${encodeURIComponent(student.id)}/transfer`, { targetClassId: target, transferDate: date, reason: reason.trim(), requestId: requestId.current }),
      "Không chuyển lớp được. Dữ liệu đã nhập vẫn được giữ.");
    if (ok) onDone(`Đã chuyển ${student.name}: ${cls.name} → ${name}.`);
  }
  return (
    <Dialog title="Chuyển lớp học sinh" subtitle={`${student.name} · đang học ${cls.name}`} onClose={onClose} busy={act.busy} error={act.error}
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={submit} disabled={act.busy || !targets.length}>{act.busy ? "Đang chuyển…" : "Xác nhận chuyển lớp"}</Button>
      </>}>
      {!targets.length ? <p className={noticeClass}>Chưa có lớp đang học khác để chuyển đến.</p> : (
        <div className={formGridClass}>
          <Field label="Lớp chuyển đến">
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {targets.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.students?.length || 0} học sinh</option>)}
            </select>
          </Field>
          <Field label="Ngày bắt đầu lớp mới"><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Lý do chuyển lớp" full><input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} placeholder="VD: Điều chỉnh trình độ / đổi lịch học" /></Field>
        </div>
      )}
      <div>
        <h3 className={s.subhead}>Lịch sử lớp</h3>
        <History studentId={student.id} />
      </div>
    </Dialog>
  );
}

export function DeleteStudentDialog({ cls, student, onClose, onDone }: { cls: ClassRow; student: Student; onClose: () => void; onDone: (m: string) => void }) {
  const act = useAction();
  async function submit() {
    const ok = await act.run(() => apiDelete(`/api/students/${encodeURIComponent(student.id)}`), "Không xóa được học sinh.");
    if (ok) onDone(`Đã xóa ${student.name} khỏi lớp ${cls.name}.`);
  }
  return (
    <Dialog title={`Xóa học sinh khỏi ${cls.name}`} onClose={onClose} busy={act.busy} error={act.error} size="sm"
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={submit} disabled={act.busy}>{act.busy ? "Đang xóa…" : `Xóa ${student.name}`}</Button>
      </>}>
      <p className={dangerClass}>
        <b>{student.name}</b> sẽ bị xóa khỏi hệ thống. Lịch học bù sắp tới của em sẽ bị hủy. Nếu em chỉ đổi lớp, hãy dùng “Chuyển lớp” để giữ lịch sử.
      </p>
    </Dialog>
  );
}

export function EditStudentDialog({ student, onClose, onDone }: { student: Student; onClose: () => void; onDone: (m: string) => void }) {
  const [f, setF] = useState({
    name: student.name || "", parentName: student.parentName || "", parentPhone: student.parentPhone || "",
    contact: student.contactInfo || "", note: student.note || "", studyNote: student.studyNote || "",
  });
  const act = useAction();
  async function submit() {
    if (!f.name.trim()) return act.setError("Tên học sinh không được trống.");
    const ok = await act.run(() => apiPatch(`/api/students/${encodeURIComponent(student.id)}`, {
      name: f.name.trim(), parentName: f.parentName.trim(), parentPhone: f.parentPhone.trim(), contact: f.contact.trim(), note: f.note.trim(),
      studyNote: f.studyNote.trim(),
    }), "Không lưu được thông tin học sinh.");
    if (ok) onDone(`Đã cập nhật thông tin ${f.name.trim()}.`);
  }
  return (
    <Dialog title="Sửa thông tin học sinh" subtitle={student.name} onClose={onClose} busy={act.busy} error={act.error}
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={submit} disabled={act.busy}>{act.busy ? "Đang lưu…" : "Lưu thay đổi"}</Button>
      </>}>
      <form className={formGridClass} onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Họ tên học sinh"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} /></Field>
        <Field label="Phụ huynh / người liên hệ"><input value={f.parentName} onChange={(e) => setF({ ...f, parentName: e.target.value })} maxLength={120} /></Field>
        <Field label="Số điện thoại"><input type="tel" inputMode="tel" value={f.parentPhone} onChange={(e) => setF({ ...f, parentPhone: e.target.value })} maxLength={20} /></Field>
        <Field label="Liên hệ khác"><input value={f.contact} onChange={(e) => setF({ ...f, contact: e.target.value })} maxLength={200} /></Field>
        <Field label="Tình trạng học (giáo viên thấy ở điểm danh, đánh giá)" full><input value={f.studyNote} onChange={(e) => setF({ ...f, studyNote: e.target.value })} maxLength={80} placeholder="VD: Học tốt, yếu phần đọc" /></Field>
        <Field label="Ghi chú" full><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={500} /></Field>
        <button type="submit" hidden aria-hidden />
      </form>
    </Dialog>
  );
}

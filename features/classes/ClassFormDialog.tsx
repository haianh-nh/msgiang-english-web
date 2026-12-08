"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { ClashNotice } from "@/components/ui/ClashNotice";
import { Dialog, Field, formGridClass, noticeClass } from "@/components/ui/Dialog";
import { apiPatch, apiPost, clashOf } from "@/lib/client/api";
import { addDaysYmd } from "@/lib/client/vn-time";
import { latestTime, upcomingVersion } from "@/features/schedule/sessions";

const dmy = (d: string) => d.split("-").reverse().join("/");
import { useAction } from "@/lib/client/use-action";
import { CLASS_TIME_SLOTS } from "@/features/schedule/SessionManageDialog";
import { DAYS, draftFromTime, draftSignature, firstDateOn, scheduleError, suggestPromotedName, type ClassRow, type ScheduleDraft, type Teacher } from "./derive";
import s from "./classes.module.css";

type Mode = "create" | "edit" | "promote";
type Props = {
  mode: Mode;
  source?: ClassRow;
  teachers: Teacher[];
  today: string;
  onClose: () => void;
  onDone: (message: string, classId?: string) => void;
};

const DEFAULT_ROWS: ScheduleDraft = [{ day: "Mon", start: "17:00", end: "18:30" }, { day: "Wed", start: "17:00", end: "18:30" }];

export function ClassFormDialog({ mode, source, teachers, today, onClose, onDone }: Props) {
  const initialRows = mode === "edit" && source ? draftFromTime(latestTime(source)) : [];
  const upcoming = mode === "edit" && source ? upcomingVersion(source, today) : null;
  const [name, setName] = useState(mode === "edit" ? source?.name || "" : mode === "promote" ? suggestPromotedName(source?.name || "") : "");
  const [teacherId, setTeacherId] = useState(source?.teacherId || "");
  const [taId, setTaId] = useState(source?.taId || "");
  const [rows, setRows] = useState<ScheduleDraft>(initialRows.length ? initialRows.slice(0, 2) : DEFAULT_ROWS);
  const [count, setCount] = useState(initialRows.length === 1 ? 1 : 2);
  const [startDate, setStartDate] = useState(mode === "edit" ? source?.startDate || today : "");
  const [note, setNote] = useState(mode === "edit" ? source?.note || "" : "");
  const [oneOnOne, setOneOnOne] = useState(mode === "promote" || mode === "edit" ? !!source?.oneOnOne : false);
  // A schedule change applies from this date; earlier lessons, attendance and tuition keep the old schedule.
  const [effectiveFrom, setEffectiveFrom] = useState(upcoming?.from || today);
  const [picked, setPicked] = useState<Set<string>>(new Set((source?.students || []).map((x) => x.id)));
  const act = useAction();
  const [clash, setClash] = useState<ReturnType<typeof clashOf>>(null);
  // A confirmed clash only covers the form as it was; any change asks again.
  useEffect(() => setClash(null), [teacherId, taId, rows, count, startDate, effectiveFrom]);

  const active = rows.slice(0, count);
  const effectiveStart = startDate || (mode === "edit" ? today : firstDateOn(active.map((r) => r.day), today));
  const staff = teachers.filter((t) => t.status !== "inactive" || t.id === teacherId || t.id === taId);
  const scheduleChanged = mode === "edit" && draftSignature(active) !== draftSignature(initialRows);
  const slotValues = CLASS_TIME_SLOTS.map(([a, b]) => `${a}-${b}`);

  const setRow = (i: number, patch: Partial<ScheduleDraft[number]>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function submit() {
    if (!name.trim()) return act.setError("Nhập tên lớp.");
    if (teacherId && taId && teacherId === taId) return act.setError("Giáo viên chính và TA không nên là cùng một người.");
    const err = scheduleError(active);
    if (err) return act.setError(err);
    const schedules = active.map((r) => ({ day: r.day, start: r.start, end: r.end }));
    if (mode === "promote" && !picked.size) return act.setError("Chọn ít nhất 1 học sinh để chuyển lên lớp mới.");
    let newId: string | undefined;
    const confirmTeacherConflicts = clash?.kind === "teacher";
    const ok = await act.run(async () => {
      try {
        if (mode === "create") {
          const data: any = await apiPost("/api/classes", { name: name.trim(), teacherId, assistantTeacherId: taId, startDate: effectiveStart, note, oneOnOne, schedules, confirmTeacherConflicts });
          newId = data?.class?.id;
        } else if (mode === "edit") {
          await apiPatch(`/api/classes/${encodeURIComponent(source!.id)}`, {
            name: name.trim(), teacherId, assistantTeacherId: taId, startDate: effectiveStart, note, oneOnOne, schedules, confirmTeacherConflicts,
            ...(scheduleChanged ? { scheduleEffectiveFrom: effectiveFrom } : {}),
          });
        } else {
          const data: any = await apiPost("/api/classes/transfer", {
            sourceClassId: source!.id, name: name.trim(), teacherId, assistantTeacherId: taId, startDate: effectiveStart,
            oldEndDate: addDaysYmd(effectiveStart, -1), schedules, studentIds: [...picked], oneOnOne,
          });
          newId = data?.newClass?.id;
        }
      } catch (e) {
        setClash(clashOf(e));
        throw e;
      }
    }, "Không lưu được lớp, thử lại.");
    if (!ok) return;
    if (mode === "create") onDone(`Đã tạo lớp ${name.trim()}.`, newId);
    else if (mode === "edit") onDone(`Đã cập nhật lớp ${name.trim()}.`);
    else onDone(`Đã chuyển ${source!.name} sang lớp mới ${name.trim()} với ${picked.size} học sinh.`, newId);
  }

  const title = mode === "create" ? "Tạo lớp mới" : mode === "edit" ? `Sửa lớp ${source?.name}` : `Chuyển cả lớp ${source?.name}`;
  return (
    <Dialog title={title} onClose={onClose} busy={act.busy} error={act.error} size="lg"
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={submit} disabled={act.busy}>
          {act.busy ? "Đang lưu…" : clash?.kind === "teacher" ? "Vẫn lưu dù trùng giờ" : mode === "create" ? "Tạo lớp" : mode === "edit" ? "Lưu thay đổi" : "Tạo lớp mới & chuyển lớp"}
        </Button>
      </>}>
      <ClashNotice clash={clash} />
      {mode === "promote" && (
        <p className={noticeClass}>Tạo lớp mới cho kỳ tiếp theo. Lớp {source?.name} sẽ kết thúc vào ngày trước ngày bắt đầu lớp mới và chuyển xuống “Lớp đã học”; điểm danh, đánh giá và lịch sử vẫn được giữ.</p>
      )}
      <div className={formGridClass}>
        <Field label={mode === "promote" ? "Tên lớp mới" : "Tên lớp"}>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: G3.1" maxLength={80} />
        </Field>
        <Field label="Ngày bắt đầu">
          <input type="date" value={effectiveStart} onChange={(e) => setStartDate(e.target.value)} />
        </Field>
        <label style={{ gridColumn: "1 / -1", display: "flex", gap: 8, alignItems: "center", fontWeight: 600 }}>
          <input type="checkbox" checked={oneOnOne} onChange={(e) => setOneOnOne(e.target.checked)} />
          Lớp 1-1 (một học sinh, tính lương mức dạy 1-1)
        </label>
        <Field label="Giáo viên">
          <select value={teacherId || ""} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">Chưa phân công</option>
            {staff.map((t) => <option key={t.id} value={t.id}>{t.name || "Giáo viên"}</option>)}
          </select>
        </Field>
        <Field label="TA / Trợ giảng">
          <select value={taId || ""} onChange={(e) => setTaId(e.target.value)}>
            <option value="">Không có TA</option>
            {staff.map((t) => <option key={t.id} value={t.id}>{t.name || "Giáo viên"}</option>)}
          </select>
        </Field>
      </div>

      <fieldset className={s.scheduleBox}>
        <legend>Lịch học</legend>
        <Field label="Số buổi mỗi tuần">
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            <option value={1}>1 buổi / tuần</option>
            <option value={2}>2 buổi / tuần</option>
          </select>
        </Field>
        {active.map((r, i) => {
          const value = `${r.start}-${r.end}`;
          const options = slotValues.includes(value) ? slotValues : [value, ...slotValues];
          return (
            <div key={i} className={formGridClass}>
              <Field label={`Buổi ${i + 1} · Ngày học`}>
                <select value={r.day} onChange={(e) => setRow(i, { day: e.target.value as any })}>
                  {DAYS.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
                </select>
              </Field>
              <Field label={`Buổi ${i + 1} · Khung giờ`}>
                <select value={value} onChange={(e) => { const [a, b] = e.target.value.split("-"); setRow(i, { start: a, end: b }); }}>
                  {options.map((v) => <option key={v} value={v}>{v.replace("-", " – ")}</option>)}
                </select>
              </Field>
            </div>
          );
        })}
        {upcoming && !scheduleChanged && (
          <p className={noticeClass}>Lớp đã hẹn đổi sang lịch này từ ngày {dmy(upcoming.from)}. Trước ngày đó lớp vẫn học theo lịch hiện tại.</p>
        )}
        {scheduleChanged && (
          <>
            <Field label="Áp dụng lịch mới từ ngày">
              <input type="date" value={effectiveFrom} min={source?.startDate || undefined} onChange={(e) => setEffectiveFrom(e.target.value)} />
            </Field>
            <p className={noticeClass}>
              {effectiveFrom && source?.startDate && effectiveFrom <= source.startDate
                ? "Chọn từ ngày khai giảng: lịch mới thay cho cả lịch cũ, kể cả các tuần đã qua và học phí tháng chưa gửi tin."
                : `Trước ngày ${dmy(effectiveFrom || today)} lớp giữ lịch cũ: lịch dạy, điểm danh và học phí các buổi trước không đổi. Từ ngày đó lớp học theo lịch mới.`}
            </p>
          </>
        )}
      </fieldset>

      {mode !== "promote" && (
        <Field label="Ghi chú lớp" full>
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ghi chú nội bộ về lớp…" maxLength={1000} />
        </Field>
      )}

      {mode === "promote" && (
        <fieldset className={s.scheduleBox}>
          <legend>Học sinh chuyển lên lớp mới ({picked.size}/{source?.students?.length || 0})</legend>
          <div className={s.inlineActions}>
            <Button variant="ghost" size="sm" type="button" onClick={() => setPicked(new Set((source?.students || []).map((x) => x.id)))}>Chọn tất cả</Button>
            <Button variant="ghost" size="sm" type="button" onClick={() => setPicked(new Set())}>Bỏ chọn</Button>
          </div>
          <div className={s.checkGrid}>
            {(source?.students || []).map((st) => (
              <label key={st.id} className={s.checkItem}>
                <input type="checkbox" checked={picked.has(st.id)}
                  onChange={() => setPicked((p) => { const n = new Set(p); n.has(st.id) ? n.delete(st.id) : n.add(st.id); return n; })} />
                <span>{st.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </Dialog>
  );
}

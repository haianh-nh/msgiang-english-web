"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { ClashNotice } from "@/components/ui/ClashNotice";
import { Dialog, Field, formGridClass, noticeClass } from "@/components/ui/Dialog";
import { apiDelete, apiPost, clashOf } from "@/lib/client/api";
import { useAction } from "@/lib/client/use-action";
import type { WeekSession } from "./week";

type Staff = { id: string; name?: string; status?: string };
type Role = "teacher" | "ta";
const LABEL: Record<Role, string> = { teacher: "Giáo viên", ta: "TA" };

/** Dạy thay: pick who teaches / assists this one lesson. Hours move to that person. */
export function SubstituteDialog({ session, staff, onClose, onDone }: { session: WeekSession; staff: Staff[]; onClose: () => void; onDone: (message: string) => void }) {
  const act = useAction();
  const [role, setRole] = useState<Role>("teacher");
  const [person, setPerson] = useState("");
  const [clash, setClash] = useState<ReturnType<typeof clashOf>>(null);
  const current = role === "teacher" ? { id: session.teacherId, name: session.teacher, original: session.covered?.teacher } : { id: session.taId, name: session.ta, original: session.covered?.ta };
  const other = role === "teacher" ? session.taId : session.teacherId;
  const choices = staff.filter((t) => t.status !== "inactive" && t.id !== current.id && t.id !== other).sort((a, b) => String(a.name).localeCompare(String(b.name), "vi"));
  const label = `${session.className} · ${session.date.split("-").reverse().slice(0, 2).join("/")} ${session.start}–${session.end}`;

  const save = () => act.run(async () => {
    if (!person) throw new Error("Chọn người dạy thay.");
    try {
      await apiPost("/api/schedule/substitutions", { sessionKey: session.key, role, substituteTeacherId: person, confirmTeacherConflicts: clash?.kind === "teacher" });
    } catch (e) {
      setClash(clashOf(e));
      throw e;
    }
    onDone(`${staff.find((t) => t.id === person)?.name || "Người dạy thay"} dạy thay ${LABEL[role].toLowerCase()} buổi ${label}.`);
  }, "Không lưu được dạy thay.");

  const remove = () => act.run(async () => {
    await apiDelete("/api/schedule/substitutions", { sessionKey: session.key, role });
    onDone(`Đã bỏ dạy thay ${LABEL[role].toLowerCase()} buổi ${label}.`);
  }, "Không bỏ được dạy thay.");

  return (
    <Dialog title="Giáo viên dạy thay" subtitle={label} size="sm" onClose={onClose} busy={act.busy} error={act.error}
      footer={<>
        {current.original && <Button variant="ghost" type="button" onClick={remove} disabled={act.busy}>Bỏ dạy thay</Button>}
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={save} disabled={act.busy}>{act.busy ? "Đang lưu…" : clash?.kind === "teacher" ? "Vẫn lưu dù trùng giờ" : "Lưu dạy thay"}</Button>
      </>}>
      <div className={formGridClass}>
        <Field label="Dạy thay cho">
          <select value={role} onChange={(e) => { setRole(e.target.value as Role); setPerson(""); setClash(null); }}>
            <option value="teacher">Giáo viên{session.teacher ? ` (${session.teacher})` : ""}</option>
            <option value="ta" disabled={!session.taId && !session.covered?.ta}>TA{session.ta ? ` (${session.ta})` : " (lớp không có TA)"}</option>
          </select>
        </Field>
        <Field label="Người dạy thay">
          <select value={person} onChange={(e) => { setPerson(e.target.value); setClash(null); }}>
            <option value="">Chọn nhân viên…</option>
            {choices.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
      </div>
      {current.original && <p className={noticeClass}>Đang có người dạy thay: {current.name} (thay {current.original}). Chọn người khác để đổi, hoặc bấm Bỏ dạy thay.</p>}
      <p className={noticeClass}>Giờ dạy của buổi này được tính cho người dạy thay thay vì {current.original || current.name || "người được phân công"}. Người dạy thay cũng điểm danh được buổi này.</p>
      <ClashNotice clash={clash} />
    </Dialog>
  );
}

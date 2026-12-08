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
const ROLES: Role[] = ["teacher", "ta"];

/**
 * Dạy thay: one row for the teacher and one for the TA. Replace either, both, or neither
 * ("Không thay"). Hours of a replaced role move to the substitute.
 */
export function SubstituteDialog({ session, staff, onClose, onDone }: { session: WeekSession; staff: Staff[]; onClose: () => void; onDone: (message: string) => void }) {
  const act = useAction();
  const [clash, setClash] = useState<ReturnType<typeof clashOf>>(null);

  // Who the lesson belongs to, and who (if anyone) replaces them now.
  const info: Record<Role, { original: string; originalId: string | null; current: string; has: boolean }> = {
    teacher: {
      original: session.covered?.teacher || session.teacher || "",
      originalId: session.covered?.teacher ? null : session.teacherId || null,
      current: session.covered?.teacher ? String(session.teacherId || "") : "",
      has: true,
    },
    ta: {
      original: session.covered?.ta || session.ta || "",
      originalId: session.covered?.ta ? null : session.taId || null,
      current: session.covered?.ta ? String(session.taId || "") : "",
      has: !!session.taId || !!session.covered?.ta,
    },
  };
  const [pick, setPick] = useState<Record<Role, string>>({ teacher: info.teacher.current, ta: info.ta.current });
  const own = new Set([info.teacher.originalId, info.ta.originalId].filter(Boolean) as string[]);
  const choices = staff.filter((t) => t.status !== "inactive" && !own.has(t.id)).sort((a, b) => String(a.name).localeCompare(String(b.name), "vi"));
  const nameOf = (id: string) => staff.find((t) => t.id === id)?.name || "Người dạy thay";
  const label = `${session.className} · ${session.date.split("-").reverse().slice(0, 2).join("/")} ${session.start}–${session.end}`;
  const changed = ROLES.filter((r) => info[r].has && pick[r] !== info[r].current);

  const save = () => act.run(async () => {
    if (pick.teacher && pick.teacher === pick.ta) throw new Error("Một người không dạy thay cả giáo viên lẫn TA của cùng buổi.");
    if (!changed.length) { onClose(); return; }
    const done: string[] = [];
    for (const role of changed) {
      const who = role === "teacher" ? "giáo viên" : "TA";
      if (!pick[role]) {
        await apiDelete("/api/schedule/substitutions", { sessionKey: session.key, role });
        done.push(`bỏ dạy thay ${who}`);
        continue;
      }
      try {
        await apiPost("/api/schedule/substitutions", { sessionKey: session.key, role, substituteTeacherId: pick[role], confirmTeacherConflicts: clash?.kind === "teacher" });
      } catch (e) {
        setClash(clashOf(e));
        throw e;
      }
      done.push(`${nameOf(pick[role])} dạy thay ${who}`);
    }
    onDone(`Buổi ${label}: ${done.join(", ")}.`);
  }, "Không lưu được dạy thay.");

  return (
    <Dialog title="Dạy thay" subtitle={label} size="sm" onClose={onClose} busy={act.busy} error={act.error}
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={save} disabled={act.busy}>{act.busy ? "Đang lưu…" : clash?.kind === "teacher" ? "Vẫn lưu dù trùng giờ" : "Lưu dạy thay"}</Button>
      </>}>
      <div className={formGridClass}>
        {ROLES.map((role) => {
          const i = info[role];
          const title = role === "teacher" ? `Thay giáo viên (${i.original || "chưa phân công"})` : i.has ? `Thay TA (${i.original || "—"})` : "Thay TA (lớp không có TA)";
          return (
            <Field key={role} label={title} full>
              <select value={pick[role]} disabled={!i.has || act.busy} onChange={(e) => { setPick({ ...pick, [role]: e.target.value }); setClash(null); }}>
                <option value="">{i.has ? `Không thay (${i.original || "người được phân công"} dạy)` : "Không có TA"}</option>
                {choices.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          );
        })}
      </div>
      <p className={noticeClass}>Có thể thay giáo viên, thay TA hoặc thay cả hai. Giờ dạy của vai trò được thay tính cho người dạy thay, và người dạy thay điểm danh được buổi này.</p>
      <ClashNotice clash={clash} />
    </Dialog>
  );
}

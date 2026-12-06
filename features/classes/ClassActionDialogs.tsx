"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { Dialog, Field, dangerClass, noticeClass } from "@/components/ui/Dialog";
import { apiDelete, apiPatch } from "@/lib/client/api";
import { useAction } from "@/lib/client/use-action";
import type { ClassRow } from "./derive";

export function EndClassDialog({ cls, today, onClose, onDone }: { cls: ClassRow; today: string; onClose: () => void; onDone: (m: string) => void }) {
  const [endDate, setEndDate] = useState(today);
  const act = useAction();
  async function submit() {
    const ok = await act.run(() => apiPatch(`/api/classes/${encodeURIComponent(cls.id)}`, { status: "ended", endDate }), "Không kết thúc được lớp.");
    if (ok) onDone(`Đã kết thúc lớp ${cls.name}.`);
  }
  return (
    <Dialog title={`Kết thúc lớp ${cls.name}`} onClose={onClose} busy={act.busy} error={act.error} size="sm"
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={submit} disabled={act.busy || !endDate}>{act.busy ? "Đang lưu…" : "Kết thúc lớp"}</Button>
      </>}>
      <Field label="Ngày kết thúc"><input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></Field>
      <p className={noticeClass}>Lớp chuyển xuống “Lớp đã học” và bị khóa chỉnh sửa. Điểm danh, đánh giá và lịch sử vẫn được giữ.</p>
    </Dialog>
  );
}

export function DeleteClassDialog({ cls, onClose, onDone }: { cls: ClassRow; onClose: () => void; onDone: (m: string) => void }) {
  const [password, setPassword] = useState("");
  const act = useAction();
  async function submit() {
    if (!password) return act.setError("Nhập mật khẩu của bạn để xác nhận.");
    const ok = await act.run(() => apiDelete(`/api/classes/${encodeURIComponent(cls.id)}`, { password }), "Không xóa được lớp.");
    if (ok) onDone(`Đã xóa lớp ${cls.name} và dữ liệu liên quan.`);
  }
  return (
    <Dialog title={`Xóa lớp ${cls.name}`} onClose={onClose} busy={act.busy} error={act.error} size="sm"
      footer={<>
        <Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button>
        <Button type="button" onClick={submit} disabled={act.busy}>{act.busy ? "Đang xóa…" : "Xác nhận xóa lớp"}</Button>
      </>}>
      <p className={dangerClass}>
        <b>Không hoàn tác được.</b> Lớp, {cls.students?.length || 0} học sinh, lịch học, điểm danh, học bù, đánh giá và tình trạng học phí của các em sẽ bị xóa hẳn.
        Nếu lớp chỉ đã học xong, hãy dùng “Kết thúc lớp” để giữ lịch sử.
      </p>
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field label="Mật khẩu của bạn">
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  );
}

"use client";

import { useState } from "react";
import useSWR from "swr";
import { asciiUpper, VN_BANKS } from "@/lib/vietqr";
import { Button, ErrorState, Skeleton } from "@/components/ui";
import { Field, formGridClass, noticeClass } from "@/components/ui/Dialog";
import { ChangePasswordForm } from "@/features/auth/ChangePasswordForm";
import { apiPost, swrFetcher } from "@/lib/client/api";
import { roleLabel } from "@/lib/client/roles";
import { useSession } from "@/lib/client/session";
import { useAction } from "@/lib/client/use-action";
import s from "@/features/teachers/teachers.module.css";

type Settings = { tuition_bank_bin?: string; tuition_bank_account?: string; tuition_bank_holder?: string; center_name: string; tuition_per_session?: number; session_capacity: number; late_attendance_penalty?: number; late_penalty_from?: string };

export function SettingsPage() {
  const { user } = useSession();
  const admin = !!user?.roles?.includes("admin");
  const [flash, setFlash] = useState("");
  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>{admin ? "Cài đặt" : "Tài khoản"}</h1>
          <p className={s.sub}>{user?.name} · {user ? roleLabel(user) : ""} · {user?.phone}</p>
        </div>
      </header>
      {flash && <p className={s.flash} role="status">{flash}</p>}
      {admin && <CenterSettings onSaved={setFlash} />}
      {admin && <BankSettings onSaved={setFlash} />}
      <section className={s.section} aria-labelledby="pw">
        <h2 id="pw">Đổi mật khẩu</h2>
        <ChangePasswordForm needCurrent onDone={() => setFlash("Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.")} />
      </section>
      {admin && (
        <section className={s.section} aria-labelledby="bk">
          <h2 id="bk">Sao lưu dữ liệu</h2>
          <p className={noticeClass}>Tải toàn bộ dữ liệu về một file JSON (không gồm mật khẩu). Giữ file ở nơi an toàn: trong đó có SĐT phụ huynh và học phí.</p>
          <div className={s.row}><a className="btnLink" href="/api/backup/export" download><Button type="button" variant="ghost">Tải file sao lưu</Button></a></div>
        </section>
      )}
    </div>
  );
}

function CenterSettings({ onSaved }: { onSaved: (msg: string) => void }) {
  const q = useSWR<{ settings: Settings }>("/api/settings", swrFetcher as any);
  const act = useAction();
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  if (q.error) return <ErrorState message={(q.error as Error).message} onRetry={() => q.mutate()} />;
  if (!q.data) return <Skeleton lines={3} />;
  const cur = q.data.settings;
  const v = draft ?? {
    center_name: cur.center_name, tuition_per_session: String(cur.tuition_per_session ?? ""), session_capacity: String(cur.session_capacity),
    late_attendance_penalty: String(cur.late_attendance_penalty ?? ""), late_penalty_from: String(cur.late_penalty_from ?? ""),
  };
  const changed = (k: keyof Settings) => String(v[k]).trim() !== String(cur[k] ?? "");

  async function save() {
    const price = Number(v.tuition_per_session), cap = Number(v.session_capacity);
    if (!v.center_name.trim()) return act.setError("Nhập tên trung tâm.");
    if (!Number.isInteger(price) || price < 0) return act.setError("Đơn giá phải là số nguyên không âm.");
    if (!Number.isInteger(cap) || cap < 1 || cap > 100) return act.setError("Sĩ số tối đa từ 1 đến 100.");
    if (changed("late_attendance_penalty") && (!Number.isInteger(Number(v.late_attendance_penalty)) || Number(v.late_attendance_penalty) < 0)) return act.setError("Tiền phạt phải là số nguyên không âm.");
    if (changed("late_penalty_from") && !/^\d{4}-\d{2}-\d{2}$/.test(v.late_penalty_from)) return act.setError("Chọn ngày bắt đầu phạt.");
    const keys = (["center_name", "tuition_per_session", "session_capacity", "late_attendance_penalty", "late_penalty_from"] as const).filter(changed);
    if (!keys.length) return act.setError("Chưa có thay đổi.");
    const ok = await act.run(async () => {
      for (const key of keys) await apiPost("/api/settings", { key, value: String(v[key]).trim() });
    }, "Không lưu được cài đặt.");
    await q.mutate();
    if (ok) { setDraft(null); onSaved("Đã lưu cài đặt trung tâm."); }
  }

  return (
    <section className={s.section} aria-labelledby="ct">
      <h2 id="ct">Trung tâm</h2>
      <div className={formGridClass}>
        <Field label="Tên trung tâm" full><input value={v.center_name} onChange={(e) => setDraft({ ...v, center_name: e.target.value })} /></Field>
        <Field label="Học phí mỗi buổi (đ)"><input value={v.tuition_per_session} inputMode="numeric" onChange={(e) => setDraft({ ...v, tuition_per_session: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Phạt điểm danh muộn (đ/buổi)"><input value={v.late_attendance_penalty} inputMode="numeric" onChange={(e) => setDraft({ ...v, late_attendance_penalty: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Áp dụng phạt từ ngày"><input type="date" value={v.late_penalty_from} onChange={(e) => setDraft({ ...v, late_penalty_from: e.target.value })} /></Field>
        <Field label="Sĩ số tối đa mỗi buổi"><input value={v.session_capacity} inputMode="numeric" onChange={(e) => setDraft({ ...v, session_capacity: e.target.value.replace(/\D/g, "") })} /></Field>
      </div>
      <p className={noticeClass}>Phạt khi buổi học được điểm danh lần đầu sau 0 giờ đêm của ngày học. Buổi có TA thì giáo viên và TA mỗi người chịu một nửa.</p>
      {changed("tuition_per_session") && <p className={noticeClass}>Đơn giá mới áp dụng ngay cho mọi tháng chưa gửi tin và chưa nộp, kể cả tiền nợ cũ của những tháng đó. Tháng đã gửi tin hoặc đã nộp giữ số cũ.</p>}
      {act.error && <p className={s.error} role="alert">{act.error}</p>}
      <div className={s.row}><Button type="button" onClick={save} disabled={act.busy}>{act.busy ? "Đang lưu…" : "Lưu cài đặt"}</Button></div>
    </section>
  );
}

/** Account that receives tuition; the VietQR codes on tuition messages are made from it. */
function BankSettings({ onSaved }: { onSaved: (msg: string) => void }) {
  const q = useSWR<{ settings: Settings }>("/api/settings", swrFetcher as any);
  const act = useAction();
  const [draft, setDraft] = useState<Record<"tuition_bank_bin" | "tuition_bank_account" | "tuition_bank_holder", string> | null>(null);
  if (!q.data) return null;
  const cur = q.data.settings;
  const v = draft ?? { tuition_bank_bin: cur.tuition_bank_bin || "", tuition_bank_account: cur.tuition_bank_account || "", tuition_bank_holder: cur.tuition_bank_holder || "" };
  const keys = (["tuition_bank_bin", "tuition_bank_account", "tuition_bank_holder"] as const).filter((k) => v[k].trim() !== String(cur[k] ?? ""));

  async function save() {
    if (!VN_BANKS.some((b) => b.bin === v.tuition_bank_bin)) return act.setError("Chọn ngân hàng.");
    if (!/^\d{4,19}$/.test(v.tuition_bank_account)) return act.setError("Số tài khoản chỉ gồm 4–19 chữ số.");
    if (!/^[A-Z][A-Z ]{1,49}$/.test(v.tuition_bank_holder.trim())) return act.setError("Nhập tên chủ tài khoản như trên thẻ ngân hàng.");
    if (!keys.length) return act.setError("Chưa có thay đổi.");
    const ok = await act.run(async () => {
      for (const key of keys) await apiPost("/api/settings", { key, value: v[key].trim() });
    }, "Không lưu được tài khoản.");
    await q.mutate();
    if (ok) { setDraft(null); onSaved("Đã lưu tài khoản nhận học phí."); }
  }

  return (
    <section className={s.section} aria-labelledby="bank">
      <h2 id="bank">Tài khoản nhận học phí</h2>
      <div className={formGridClass}>
        <Field label="Ngân hàng nhận học phí">
          <select value={v.tuition_bank_bin} onChange={(e) => setDraft({ ...v, tuition_bank_bin: e.target.value })}>
            <option value="">Chọn ngân hàng…</option>
            {VN_BANKS.map((b) => <option key={b.bin} value={b.bin}>{b.name}</option>)}
          </select>
        </Field>
        <Field label="Số tài khoản"><input value={v.tuition_bank_account} inputMode="numeric" onChange={(e) => setDraft({ ...v, tuition_bank_account: e.target.value.replace(/\D/g, "") })} /></Field>
        <Field label="Chủ tài khoản" full><input value={v.tuition_bank_holder} placeholder="NGUYEN VAN A" onChange={(e) => setDraft({ ...v, tuition_bank_holder: asciiUpper(e.target.value) + (/\s$/.test(e.target.value) ? " " : "") })} /></Field>
      </div>
      <p className={noticeClass}>Mã QR chuyển khoản trên tin học phí được tạo từ tài khoản này, kèm sẵn số tiền và nội dung của từng học sinh. Đổi tài khoản thì mã của các tin gửi sau sẽ đổi theo.</p>
      {act.error && <p className={s.error} role="alert">{act.error}</p>}
      <div className={s.row}><Button type="button" onClick={save} disabled={act.busy}>{act.busy ? "Đang lưu…" : "Lưu tài khoản"}</Button></div>
    </section>
  );
}

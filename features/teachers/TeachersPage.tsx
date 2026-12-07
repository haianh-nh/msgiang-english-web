"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { Button, EmptyState, ErrorState, Skeleton } from "@/components/ui";
import { Dialog, Field, dangerClass, formGridClass, noticeClass } from "@/components/ui/Dialog";
import { apiDelete, apiGet, apiPatch, apiPost, swrFetcher } from "@/lib/client/api";
import { draftFromProfile, emptyPay, PayFields, payProblem, savePay, type PayDraft } from "@/features/payroll/PayFields";

const payFilled = (d: PayDraft) => d.payTouched || !!d.bankName || !!d.accountNumber || !!d.accountName || !!d.qrFile;
import { useSession } from "@/lib/client/session";
import { useAction } from "@/lib/client/use-action";
import { assignments, canEdit, choicesFor, filterTeachers, primaryRole, roleText, ROLE_CHOICES, type ClassLite, type Filters, type RoleChoice, type Teacher } from "./derive";
import s from "./teachers.module.css";

type Secret = { title: string; name: string; phone: string; password: string };

export function TeachersPage() {
  const { user } = useSession();
  const tq = useSWR<{ teachers: Teacher[] }>("/api/teachers", swrFetcher as any);
  const cq = useSWR<{ classes: ClassLite[] }>("/api/classes", swrFetcher as any);
  const isAdminUser = !!user?.roles?.includes("admin");
  const payQ = useSWR<{ staff: { teacherId: string | null; rate: unknown; bankReady: boolean }[] }>(isAdminUser ? "/api/payroll/staff" : null, swrFetcher as any);
  const payOf = (id: string) => payQ.data?.staff?.find((x) => x.teacherId === id);
  const [f, setF] = useState<Filters>({ q: "", role: "", status: "" });
  const [editing, setEditing] = useState<Teacher | "new" | null>(null);
  const [resetting, setResetting] = useState<Teacher | null>(null);
  const [deleting, setDeleting] = useState<Teacher | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);
  const [flash, setFlash] = useState("");
  const teachers = tq.data?.teachers || [];
  const byTeacher = assignments(cq.data?.classes || []);
  const shown = filterTeachers(teachers, f);
  const active = teachers.filter((t) => t.status !== "inactive").length;

  const done = (msg: string) => {
    setFlash(msg);
    tq.mutate();
    cq.mutate();
    payQ.mutate();
  };

  return (
    <div className={s.page}>
      <header className={s.head}>
        <div>
          <h1>Nhân viên</h1>
          <p className={s.sub}>{active} đang làm việc, {teachers.length - active} đã nghỉ. Gán lớp ở mục Sửa lớp.</p>
        </div>
        <Button type="button" onClick={() => setEditing("new")}>+ Thêm nhân viên</Button>
      </header>
      {flash && <p className={s.flash} role="status">{flash}</p>}

      <div className={s.toolbar}>
        <label className={s.filter} data-grow>
          Tìm
          <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Tên, SĐT, email" />
        </label>
        <label className={s.filter}>
          Vai trò
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Filters["role"] })}>
            <option value="">Tất cả</option>
            {ROLE_CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </label>
        <label className={s.filter}>
          Trạng thái
          <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Filters["status"] })}>
            <option value="">Tất cả</option>
            <option value="active">Đang làm</option>
            <option value="inactive">Đã nghỉ</option>
          </select>
        </label>
      </div>

      {tq.error ? <ErrorState message={(tq.error as Error).message} onRetry={() => tq.mutate()} /> : !tq.data ? <Skeleton lines={4} /> : !shown.length ? <EmptyState text="Không có nhân viên nào khớp." /> : (
        <ul className={s.grid}>
          {shown.map((t) => {
            const list = byTeacher.get(t.id) || [];
            const editable = canEdit(user, t);
            const self = t.userId === user?.id;
            return (
              <li key={t.id || `u:${t.userId}`} className={s.card} data-inactive={t.status === "inactive" || undefined} aria-label={t.name}>
                <div className={s.cardHead}>
                  <h2>{t.name}{self ? " (bạn)" : ""}</h2>
                  <span className={s.tag} data-role={primaryRole(t.roles)}>{roleText(t.roles)}</span>
                </div>
                <p className={s.meta}>{[t.phone, t.email].filter(Boolean).join(" · ") || "Chưa có liên hệ"}</p>
                {t.status === "inactive" && <p className={s.warn}>Đã nghỉ · không đăng nhập được</p>}
                {t.mustChangePassword && t.status !== "inactive" && <p className={s.warn}>Chưa đổi mật khẩu được cấp</p>}
                {isAdminUser && payQ.data?.staff && !t.roles.includes("admin") && (!payOf(t.id)?.rate || !payOf(t.id)?.bankReady) && (
                  <p className={s.warn}>{!payOf(t.id)?.rate ? "Chưa có thông tin lương" : "Chưa có tài khoản ngân hàng"}</p>
                )}
                {t.note && <p className={s.meta}>{t.note}</p>}
                {list.length ? (
                  <ul className={s.classes} aria-label="Lớp đang dạy">
                    {list.map((a) => <li key={a.id + a.as}><Link href={`/lop-hoc/${a.id}`}>{a.name}{a.as === "TA" ? " · TA" : ""}</Link></li>)}
                  </ul>
                ) : (t.roles.includes("teacher") || t.roles.includes("ta")) ? <p className={s.meta}>Chưa gán lớp đang học</p> : null}
                {editable && (
                  <div className={s.actions}>
                    <Button variant="ghost" size="sm" type="button" onClick={() => setEditing(t)}>Sửa</Button>
                    {!self && t.id && <Button variant="ghost" size="sm" type="button" onClick={() => setResetting(t)}>Cấp lại mật khẩu</Button>}
                    {!self && t.id && <Button variant="ghost" size="sm" type="button" onClick={() => setDeleting(t)}>Xóa</Button>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {editing && (
        <TeacherDialog
          teacher={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(msg, sec) => { setEditing(null); done(msg); if (sec) setSecret(sec); }}
        />
      )}
      {resetting && <ResetDialog teacher={resetting} onClose={() => setResetting(null)} onDone={(sec) => { setResetting(null); setSecret(sec); done(`Đã cấp mật khẩu mới cho ${sec.name}.`); }} />}
      {deleting && <DeleteDialog teacher={deleting} classes={byTeacher.get(deleting.id) || []} onClose={() => setDeleting(null)} onDone={() => { const n = deleting.name; setDeleting(null); done(`Đã xóa ${n}.`); }} />}
      {secret && (
        <Dialog title={secret.title} subtitle={`${secret.name} · đăng nhập bằng ${secret.phone}`} size="sm" onClose={() => setSecret(null)} footer={<Button type="button" onClick={() => setSecret(null)}>Đã ghi lại</Button>}>
          <p className={s.secret} aria-label="Mật khẩu tạm">{secret.password}</p>
          <p className={noticeClass}>Mật khẩu này chỉ hiện một lần. Gửi riêng cho người dùng; họ sẽ phải đổi mật khẩu ở lần đăng nhập đầu.</p>
        </Dialog>
      )}
    </div>
  );
}

function TeacherDialog({ teacher, onClose, onSaved }: { teacher: Teacher | null; onClose: () => void; onSaved: (msg: string, secret?: Secret) => void }) {
  const { user } = useSession();
  const act = useAction();
  const choices = choicesFor(user);
  const initialRole = teacher ? primaryRole(teacher.roles) : "teacher";
  const [v, setV] = useState({ name: teacher?.name || "", phone: teacher?.phone || "", email: teacher?.email || "", note: teacher?.note || "", status: teacher?.status === "inactive" ? "inactive" : "active", role: initialRole as RoleChoice });
  const self = !!teacher && teacher.userId === user?.id;
  // Pay and bank: Admin only, in the same dialog (create and edit).
  const admin = !!user?.roles?.includes("admin");
  const [pay, setPay] = useState<PayDraft>(emptyPay());
  const [payLoaded, setPayLoaded] = useState(!teacher);
  useEffect(() => {
    if (!admin || !teacher) return;
    if (!teacher.id) { setPayLoaded(true); return; }
    apiGet(`/api/payroll/profile?teacherId=${encodeURIComponent(teacher.id)}`).then((p) => { setPay(draftFromProfile(p)); setPayLoaded(true); }).catch(() => setPayLoaded(true));
  }, [admin, teacher]);

  async function save() {
    if (!v.name.trim() || !v.phone.trim()) return act.setError("Nhập tên và số điện thoại.");
    const payErr = admin ? payProblem(pay) : "";
    if (payErr) return act.setError(payErr);
    const roles = ROLE_CHOICES.find((c) => c.value === v.role)!.roles;
    const body: Record<string, unknown> = { name: v.name.trim(), phone: v.phone.trim(), email: v.email.trim() };
    await act.run(async () => {
      if (!teacher) {
        const r = await apiPost<{ teacher: Teacher; tempPassword: string }>("/api/teachers", { ...body, roles });
        if (admin && payFilled(pay)) await savePay({ teacherId: r.teacher.id }, pay);
        onSaved(`Đã thêm ${r.teacher.name}.`, { title: "Tài khoản đã tạo", name: r.teacher.name, phone: r.teacher.phone, password: r.tempPassword });
      } else {
        // Roles are only sent when changed, so roles the form cannot show are not dropped.
        const r = await apiPatch<{ teacher: Teacher }>("/api/teachers", { ...body, id: teacher.id || undefined, userId: teacher.id ? undefined : teacher.userId, note: v.note, status: v.status, ...(v.role !== initialRole ? { roles } : {}) });
        if (admin && payLoaded && payFilled(pay)) await savePay({ teacherId: r.teacher?.id || teacher.id }, pay);
        onSaved(`Đã lưu ${v.name.trim()}.`);
      }
    }, "Không lưu được nhân viên.");
  }

  const roleLocked = !!teacher && !choices.some((c) => c.value === initialRole);
  return (
    <Dialog title={teacher ? `Sửa ${teacher.name}` : "Thêm nhân viên"} onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button><Button type="button" onClick={save} disabled={act.busy}>{act.busy ? "Đang lưu…" : teacher ? "Lưu" : "Tạo tài khoản"}</Button></>}>
      <div className={formGridClass}>
        <Field label="Họ tên"><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoFocus /></Field>
        <Field label="SĐT (tên đăng nhập)"><input value={v.phone} inputMode="tel" onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
        <Field label="Email"><input value={v.email} type="email" onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        <Field label="Vai trò">
          <select value={v.role} disabled={roleLocked || self} onChange={(e) => setV({ ...v, role: e.target.value as RoleChoice })}>
            {(roleLocked ? ROLE_CHOICES : choices).map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </Field>
        {teacher && (
          <Field label="Trạng thái">
            <select value={v.status} disabled={self} onChange={(e) => setV({ ...v, status: e.target.value })}>
              <option value="active">Đang làm</option>
              <option value="inactive">Đã nghỉ (khóa đăng nhập)</option>
            </select>
          </Field>
        )}
        {teacher && <Field label="Ghi chú" full><input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>}
      </div>
      {admin && !teacher?.roles?.includes("admin") && (payLoaded ? <PayFields value={pay} onChange={setPay} /> : <p className={noticeClass}>Đang tải thông tin lương…</p>)}
      {!teacher && <p className={noticeClass}>Hệ thống tạo mật khẩu tạm 6 số và hiện cho bạn sau khi tạo.</p>}
      {self && <p className={noticeClass}>Bạn không thể tự đổi vai trò hay khóa tài khoản của mình.</p>}
    </Dialog>
  );
}

function ResetDialog({ teacher, onClose, onDone }: { teacher: Teacher; onClose: () => void; onDone: (s: Secret) => void }) {
  const act = useAction();
  const go = () => act.run(async () => {
    const r = await apiPost<{ tempPassword: string; phone: string; name: string }>(`/api/teachers/${encodeURIComponent(teacher.id)}/reset-password`);
    onDone({ title: "Mật khẩu mới", name: r.name, phone: r.phone, password: r.tempPassword });
  }, "Không cấp lại được mật khẩu.");
  return (
    <Dialog title="Cấp lại mật khẩu" subtitle={teacher.name} size="sm" onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button><Button type="button" onClick={go} disabled={act.busy}>{act.busy ? "Đang cấp…" : "Cấp mật khẩu mới"}</Button></>}>
      <p className={noticeClass}>Mật khẩu cũ hết hiệu lực ngay, và {teacher.name} bị đăng xuất khỏi mọi thiết bị.</p>
    </Dialog>
  );
}

function DeleteDialog({ teacher, classes, onClose, onDone }: { teacher: Teacher; classes: { name: string }[]; onClose: () => void; onDone: () => void }) {
  const act = useAction();
  const go = () => act.run(async () => { await apiDelete("/api/teachers", { id: teacher.id }); onDone(); }, "Không xóa được nhân viên.");
  return (
    <Dialog title={`Xóa ${teacher.name}?`} size="sm" onClose={onClose} busy={act.busy} error={act.error}
      footer={<><Button variant="ghost" type="button" onClick={onClose} disabled={act.busy}>Hủy</Button><Button type="button" onClick={go} disabled={act.busy}>{act.busy ? "Đang xóa…" : "Xóa hẳn"}</Button></>}>
      <p className={dangerClass}>Tài khoản đăng nhập bị xóa và không khôi phục được.{classes.length ? ` ${teacher.name} sẽ được gỡ khỏi ${classes.length} lớp đang học: ${classes.map((c) => c.name).join(", ")}.` : ""}</p>
      <p className={noticeClass}>Nếu người này chỉ nghỉ việc, nên chọn Sửa → Đã nghỉ để giữ lịch sử.</p>
    </Dialog>
  );
}

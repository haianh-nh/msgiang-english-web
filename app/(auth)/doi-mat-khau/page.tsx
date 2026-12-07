import { redirect } from "next/navigation";
import { ChangePasswordForm } from "@/features/auth/ChangePasswordForm";
import s from "@/features/auth/auth.module.css";
import { getSessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Đổi mật khẩu · Ms.Giang English" };

export default async function ChangePasswordPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <main className={s.page}>
      <div className={s.hero}>
        <img src="/v15/assets/logo-msgiang.webp" width={640} height={307} alt="Ms.Giang English" />
        <h1>Xin chào, {user.name}</h1>
        <p>Để bảo mật tài khoản, hãy đặt mật khẩu mới trước khi tiếp tục.</p>
      </div>
      <div className={s.card}>
        <h2>Đổi mật khẩu</h2>
        <p className={s.sub}>{user.mustChangePassword ? "Bạn cần đổi mật khẩu được cấp lần đầu." : "Đặt mật khẩu mới cho tài khoản của bạn."}</p>
        <ChangePasswordForm needCurrent={!user.mustChangePassword} />
      </div>
    </main>
  );
}

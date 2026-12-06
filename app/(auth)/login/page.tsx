import { redirect } from "next/navigation";
import { LoginForm } from "@/features/auth/LoginForm";
import { safeNext } from "@/lib/client/safe-next";
import s from "@/features/auth/auth.module.css";
import { getSessionUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Đăng nhập · Ms.Giang English" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const user = await getSessionUser();
  if (user) redirect(user.mustChangePassword ? "/doi-mat-khau" : safeNext(next));

  return (
    <main className={s.page}>
      <div className={s.hero}>
        <img src="/v15/assets/logo-msgiang.webp" width={640} height={307} alt="Ms.Giang English" />
        <h1>Quản lý trung tâm tiếng Anh mượt hơn, rõ hơn.</h1>
        <p>Lớp học, lịch dạy, điểm danh, học bù, học phí, đánh giá và thư viện tài liệu của Ms.Giang English Center.</p>
      </div>
      <div className={s.card}>
        <h2>Đăng nhập</h2>
        <p className={s.sub}>Dùng số điện thoại và mật khẩu được trung tâm cấp.</p>
        <LoginForm next={next ?? null} />
      </div>
    </main>
  );
}

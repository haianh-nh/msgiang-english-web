import { PayrollPage } from "@/features/payroll/PayrollPage";
import { requirePage } from "@/lib/server/session";

export default async function Page({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requirePage("payroll");
  const sp = await searchParams;
  const now = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
  const month = /^\d{4}-\d{2}$/.test(sp?.month || "") && sp.month! >= "2026-11" ? sp.month! : now;
  return <PayrollPage initialMonth={month} />;
}

import { TuitionPage } from "@/features/tuition/TuitionPage";
import { vnToday } from "@/lib/client/vn-time";
import { requirePage } from "@/lib/server/session";

export const metadata = { title: "Học phí · Ms.Giang English" };

export default async function Page({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requirePage("tuition");
  const { month } = await searchParams;
  return <TuitionPage today={vnToday()} initialMonth={month} />;
}

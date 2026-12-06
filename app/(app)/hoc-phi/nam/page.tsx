import { TuitionYearPage } from "@/features/tuition/TuitionYearPage";
import { vnToday } from "@/lib/client/vn-time";
import { requirePage } from "@/lib/server/session";

export const metadata = { title: "Tổng học phí năm · Ms.Giang English" };

export default async function Page() {
  await requirePage("tuition");
  return <TuitionYearPage today={vnToday()} />;
}

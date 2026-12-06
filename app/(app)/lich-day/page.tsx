import { SchedulePage } from "@/features/schedule/SchedulePage";
import { vnToday } from "@/lib/client/vn-time";
import { requirePage } from "@/lib/server/session";

export const metadata = { title: "Lịch dạy · Ms.Giang English" };

export default async function Page() {
  await requirePage("schedule");
  return <SchedulePage today={vnToday()} />;
}

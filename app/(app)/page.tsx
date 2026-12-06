import { OverviewPage } from "@/features/overview/OverviewPage";
import { vnToday } from "@/lib/client/vn-time";
import { requirePage } from "@/lib/server/session";

export const metadata = { title: "Tổng quan · Ms.Giang English" };

export default async function Page() {
  await requirePage("overview");
  return <OverviewPage today={vnToday()} />;
}

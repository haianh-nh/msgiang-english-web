import { MakeupPage } from "@/features/makeup/MakeupPage";
import { vnToday } from "@/lib/client/vn-time";
import { requirePage } from "@/lib/server/session";

export const metadata = { title: "Học bù · Ms.Giang English" };

export default async function Page() {
  await requirePage("makeup");
  return <MakeupPage today={vnToday()} />;
}

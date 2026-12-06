import { ClassesPage } from "@/features/classes/ClassesPage";
import { vnToday } from "@/lib/client/vn-time";
import { requirePage } from "@/lib/server/session";

export const metadata = { title: "Lớp học · Ms.Giang English" };

export default async function Page() {
  await requirePage("classes");
  return <ClassesPage today={vnToday()} />;
}

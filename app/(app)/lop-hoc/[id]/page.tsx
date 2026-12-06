import { ClassDetailPage } from "@/features/classes/ClassDetailPage";
import { vnToday } from "@/lib/client/vn-time";
import { requirePage } from "@/lib/server/session";

export const metadata = { title: "Lớp học · Ms.Giang English" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("classes");
  const { id } = await params;
  return <ClassDetailPage id={id} today={vnToday()} />;
}

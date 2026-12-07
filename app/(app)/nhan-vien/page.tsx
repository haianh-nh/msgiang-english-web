import { TeachersPage } from "@/features/teachers/TeachersPage";
import { requirePage } from "@/lib/server/session";

export default async function Page() {
  await requirePage("teachers");
  return <TeachersPage />;
}

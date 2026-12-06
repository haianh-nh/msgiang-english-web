import { LibraryPage } from "@/features/library/LibraryPage";
import { requirePage } from "@/lib/server/session";

export const metadata = { title: "Thư viện · Ms.Giang English" };

export default async function Page() {
  await requirePage("homework");
  return <LibraryPage />;
}

import { SettingsPage } from "@/features/settings/SettingsPage";
import { requirePage } from "@/lib/server/session";

export default async function Page() {
  await requirePage("settings");
  return <SettingsPage />;
}

import { ComingSoon } from "@/features/placeholder/ComingSoon";
import { requirePage } from "@/lib/server/session";

export default async function Page() {
  await requirePage("evaluation");
  return <ComingSoon section="evaluation" />;
}

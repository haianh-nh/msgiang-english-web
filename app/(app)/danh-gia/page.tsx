import { EvaluationPage } from "@/features/evaluation/EvaluationPage";
import { vnToday } from "@/lib/client/vn-time";
import { requirePage } from "@/lib/server/session";

export const metadata = { title: "Đánh giá · Ms.Giang English" };

export default async function Page() {
  await requirePage("evaluation");
  return <EvaluationPage today={vnToday()} />;
}

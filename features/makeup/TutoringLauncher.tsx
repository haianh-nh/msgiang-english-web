"use client";

import useSWR from "swr";
import { swrFetcher } from "@/lib/client/api";
import { pendingRows, type MakeupState } from "./derive";
import { TutoringDialog } from "./TutoringDialog";

type Teacher = { id: string; name?: string; status?: string };

/** The same "Thêm lớp học kèm" dialog as Học bù, for pages that do not already hold the makeup data. */
export function TutoringLauncher({ today, onClose, onDone }: { today: string; onClose: () => void; onDone: (message: string) => void }) {
  const stateQ = useSWR<MakeupState>(`/api/makeup/state?month=${today.slice(0, 7)}`, swrFetcher as any);
  const classesQ = useSWR<{ teachers: Teacher[] }>("/api/classes", swrFetcher as any);
  if (stateQ.error || classesQ.error) {
    return (
      <div role="alertdialog" aria-label="Lỗi">
        <p role="alert">Không tải được danh sách học sinh chờ học bù. <button type="button" onClick={onClose}>Đóng</button></p>
      </div>
    );
  }
  if (!stateQ.data || !classesQ.data) return <p aria-busy="true" aria-label="Đang tải học sinh chờ học bù" />;
  return <TutoringDialog pending={pendingRows(stateQ.data)} teachers={classesQ.data.teachers || []} today={today} onClose={onClose} onDone={onDone} />;
}

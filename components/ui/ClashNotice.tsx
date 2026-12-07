import { dangerClass, noticeClass } from "./Dialog";

/** Lists the lessons a save clashes with. Teacher clashes may be saved anyway; student clashes may not. */
export function ClashNotice({ clash }: { clash: { kind: "teacher" | "student"; lines: string[] } | null }) {
  if (!clash || !clash.lines.length) return null;
  return (
    <div className={clash.kind === "student" ? dangerClass : noticeClass} role="status" aria-label="Trùng giờ">
      <b>{clash.kind === "student" ? "Học sinh bị trùng giờ — chọn buổi khác:" : "Trùng giờ — kiểm tra lại, hoặc bấm “Vẫn lưu” nếu cố ý dạy ghép:"}</b>
      <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
        {clash.lines.slice(0, 8).map((l) => <li key={l}>{l}</li>)}
        {clash.lines.length > 8 && <li>… và {clash.lines.length - 8} buổi khác</li>}
      </ul>
    </div>
  );
}

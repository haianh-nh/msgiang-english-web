import { Card } from "@/components/ui";
import { ROUTES, type RouteKey } from "@/lib/client/roles";

/** Shown for sections not yet rebuilt in React; links to the same section in the old app. */
export function ComingSoon({ section }: { section: RouteKey }) {
  const r = ROUTES[section];
  return (
    <div style={{ display: "grid", gap: 16, maxWidth: 640 }}>
      <h1 style={{ margin: 0 }}>{r.icon} {r.label}</h1>
      <Card title="Trang này đang được làm lại" icon="🛠️">
        <p style={{ margin: 0, color: "var(--muted)" }}>
          Trong lúc chờ, bạn mở giao diện cũ rồi chọn mục <b>{r.label}</b> ở menu. Hai giao diện dùng chung một dữ liệu.
        </p>
        <a
          href="/index-v15.html"
          style={{ alignSelf: "flex-start", fontWeight: 800, color: "#fff", background: "var(--red)", padding: "10px 16px", borderRadius: 12 }}
        >
          Mở giao diện cũ →
        </a>
      </Card>
    </div>
  );
}

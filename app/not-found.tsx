import Link from "next/link";

export default function NotFound() {
  return (
    <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
      <div>
        <h1 style={{ marginBottom: 8 }}>Không tìm thấy trang</h1>
        <p style={{ color: "var(--muted)" }}>Đường dẫn này không tồn tại hoặc đã đổi.</p>
        <Link href="/" style={{ fontWeight: 800, color: "var(--red)" }}>← Về Tổng quan</Link>
      </div>
    </main>
  );
}

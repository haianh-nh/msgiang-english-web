/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    cpus: 2
  },
  async redirects() {
    return [
      { source: "/app", destination: "/", permanent: false },
      { source: "/dashboard", destination: "/", permanent: false },
      { source: "/legacy", destination: "/", permanent: false },
      // The old single-page UI was retired at switch-over; old bookmarks land on the new home page.
      { source: "/index-v:version.html", destination: "/", permanent: false },
      { source: "/v15/:path*", destination: "/", permanent: false },
      // "Giáo viên" became "Nhân viên".
      { source: "/giao-vien", destination: "/nhan-vien", permanent: true },
    ];
  },
  async headers() {
    return [
      { source: "/brand/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] },
    ];
  }
};

export default nextConfig;

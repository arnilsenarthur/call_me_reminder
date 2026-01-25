import type { NextConfig } from "next";

const backendUrl = process.env.NEXT_PUBLIC_BACKEND_URL ?? process.env.BACKEND_URL ?? "http://localhost:8001";
const turbopackRootPathname = new URL(".", import.meta.url).pathname;
const turbopackRoot =
  /^[A-Za-z]:/.test(turbopackRootPathname.slice(1, 3)) ? turbopackRootPathname.slice(1) : turbopackRootPathname;

const nextConfig: NextConfig = {
  turbopack: {
    root: turbopackRoot,
  },
  env: {
    NEXT_PUBLIC_BACKEND_URL: backendUrl,
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${backendUrl}/api/:path*` },
      { source: "/health", destination: `${backendUrl}/health` },
      { source: "/docs", destination: `${backendUrl}/docs` },
      { source: "/openapi.json", destination: `${backendUrl}/openapi.json` },
    ];
  },
};

export default nextConfig;

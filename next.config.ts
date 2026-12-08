import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-headers";

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  // forbidden() answers a CEO's write with 403 (ADR-0006).
  experimental: { authInterrupts: true },
  // Security headers on every response, API routes included (ticket #374).
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;

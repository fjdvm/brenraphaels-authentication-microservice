import { describe, expect, it } from "vitest";
import nextConfig from "../next.config";
import { securityHeaders } from "./security-headers";

const value = (key: string) => securityHeaders.find(header => header.key === key)?.value;

describe("security headers (ticket #374)", () => {
  it("sends HSTS, nosniff, a frame rule, a referrer policy and a Content-Security-Policy", () => {
    expect(value("Strict-Transport-Security")).toMatch(/max-age=\d{7,}/);
    expect(value("X-Content-Type-Options")).toBe("nosniff");
    expect(value("X-Frame-Options")).toBe("DENY");
    expect(value("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(value("Content-Security-Policy-Report-Only")).toContain("frame-ancestors 'none'");
  });

  it("starts the Content-Security-Policy report-only so it cannot break sign-in", () => {
    expect(value("Content-Security-Policy")).toBeUndefined();
    const policy = value("Content-Security-Policy-Report-Only") ?? "";
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("wss:");
  });

  it("applies to every path, API routes included", async () => {
    const rules = await nextConfig.headers?.();
    expect(rules).toEqual([{ source: "/:path*", headers: securityHeaders }]);
  });
});

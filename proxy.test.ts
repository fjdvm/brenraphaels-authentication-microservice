import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/server", () => ({ auth: { middleware: () => () => undefined } }));

import { config } from "./proxy";

// Next compiles each matcher entry as an anchored pattern over the request path.
const runsProxyFor = (path: string) =>
  config.matcher.some((pattern) => new RegExp(`^${pattern}$`).test(path));

describe("proxy matcher", () => {
  it("leaves the authorize endpoint alone so it can keep a signed-out System request through login", () => {
    // The proxy would otherwise redirect straight to /login and drop the request.
    expect(runsProxyFor("/api/integrations/authorize")).toBe(false);
  });

  it("does not exempt other paths that merely start with the authorize path", () => {
    expect(runsProxyFor("/api/integrations/authorize-anything")).toBe(true);
    expect(runsProxyFor("/api/integrations/authorize/extra")).toBe(true);
  });

  it("still leaves login and the server-to-server exchange public", () => {
    expect(runsProxyFor("/login")).toBe(false);
    expect(runsProxyFor("/api/integrations/exchange")).toBe(false);
  });

  it("leaves the server-to-server validate call public, since it carries no browser session", () => {
    expect(runsProxyFor("/api/integrations/validate")).toBe(false);
  });

  it("lets a System's server ask which Systems a person may open, since it carries no browser session", () => {
    expect(runsProxyFor("/api/integrations/systems")).toBe(false);
    expect(runsProxyFor("/api/integrations/systems-extra")).toBe(true);
    expect(runsProxyFor("/api/integrations/systems/extra")).toBe(true);
  });

  it("lets Neon Auth's signed webhook reach the password-reset email route without a session", () => {
    expect(runsProxyFor("/api/cron/anonymize-deleted-users")).toBe(false);
    expect(runsProxyFor("/api/webhooks/neon-auth")).toBe(false);
    expect(runsProxyFor("/api/webhooks/neon-auth/extra")).toBe(true);
    expect(runsProxyFor("/api/webhooks/other")).toBe(true);
  });

  it("leaves the public home page open, and only that exact path", () => {
    expect(runsProxyFor("/home")).toBe(false);
    expect(runsProxyFor("/home/extra")).toBe(true);
    expect(runsProxyFor("/homework")).toBe(true);
  });

  it("keeps guarding the portal and the password-change page", () => {
    expect(runsProxyFor("/")).toBe(true);
    expect(runsProxyFor("/change-password")).toBe(true);
    expect(runsProxyFor("/admin/users")).toBe(true);
  });
  it("lets the recipient directory authenticate System credentials without a browser session", () => {
    expect(runsProxyFor("/api/integrations/payment-details")).toBe(false);
    expect(runsProxyFor("/api/integrations/payment-details/extra")).toBe(true);
    expect(runsProxyFor("/api/integrations/staff-email")).toBe(false);
    expect(runsProxyFor("/api/integrations/staff-email/extra")).toBe(true);
    expect(runsProxyFor("/api/integrations/recipients")).toBe(false);
    expect(runsProxyFor("/api/integrations/recipients-extra")).toBe(true);
    expect(runsProxyFor("/api/integrations/recipients/extra")).toBe(true);
    expect(runsProxyFor("/api/integrations/retention-recipients")).toBe(false);
    expect(runsProxyFor("/api/integrations/retention-recipients/extra")).toBe(true);
    expect(runsProxyFor("/api/log-retention/archive")).toBe(true);
  });

});

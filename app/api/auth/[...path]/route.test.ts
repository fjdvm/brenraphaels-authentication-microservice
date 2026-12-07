import { beforeEach, describe, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({
  get: vi.fn(async () => new Response("session")),
  post: vi.fn(async () => new Response("handled")),
  invalidate: vi.fn(),
}));

vi.mock("@/lib/auth/server", () => ({ auth: { handler: () => ({ GET: spies.get, POST: spies.post }) } }));
vi.mock("@/lib/cache/portal-reads", () => ({ invalidatePortalReads: spies.invalidate }));

import { GET, POST } from "./route";

const contextFor = (path: string[]) => ({ params: Promise.resolve({ path }) });
const post = (path: string[]) =>
  POST(new Request(`https://portal.test/api/auth/${path.join("/")}`, { method: "POST" }), contextFor(path));

beforeEach(() => { vi.clearAllMocks(); });

describe("auth proxy (ticket #372)", () => {
  it.each([
    ["sign-in", "email"], ["request-password-reset"], ["forget-password"], ["reset-password"],
    ["sign-in", "username"], ["sign-in", "email-otp"], ["sign-in", "magic-link"],
    ["email-otp", "reset-password"], ["forget-password", "email-otp"], ["email-otp", "request-password-reset"],
  ])(
    "refuses a direct POST to %s, which would skip the attempt limit",
    async (...path) => {
      const response = await post(path);
      expect(response.status).toBe(404);
      expect(spies.post).not.toHaveBeenCalled();
      expect(spies.invalidate).not.toHaveBeenCalled();
    },
  );

  it("refuses a blocked path in another letter case or with a trailing slash", async () => {
    expect((await post(["Sign-In", "Email", ""])).status).toBe(404);
    expect(spies.post).not.toHaveBeenCalled();
  });

  it("passes sign-out through", async () => {
    expect(await (await post(["sign-out"])).text()).toBe("handled");
    expect(spies.invalidate).toHaveBeenCalledOnce();
  });

  it("passes session reads through", async () => {
    const response = await GET(new Request("https://portal.test/api/auth/get-session"), contextFor(["get-session"]));
    expect(await response.text()).toBe("session");
  });
});

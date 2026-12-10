import { describe, expect, it, vi } from "vitest";
import { handleStaffEmail } from "./staff-email";
import { hashToken } from "./tokens";

const NOW = new Date("2026-12-10T08:00:00Z");
const user = (over: Partial<{ isDeleted: boolean; cutOffAt: Date | null }> = {}) => ({ isDeleted: false, cutOffAt: null, ...over });
function setup(found: ReturnType<typeof user> | null = user(), system = "Ecommerce") {
  const ports = {
    findSystemByName: vi.fn(async (name: string) => (name === system ? { id: "sys", backendSecretHash: hashToken("secret") } : null)),
    findUserByEmail: vi.fn(async (email: string) => (email ? found : null)),
  };
  return ports;
}
const request = (body: unknown, name = "Ecommerce", secret = "secret") => new Request("https://portal.test/api/integrations/staff-email", {
  method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${name}:${secret}`).toString("base64")}` }, body: JSON.stringify(body),
});
const answer = async (response: Response) => ({ status: response.status, body: await response.json() });

describe("is this email an active Portal user (for Careers)", () => {
  it("answers true for an active user, looking the email up trimmed and in lower case, and says nothing else about them", async () => {
    const ports = setup();
    const response = await handleStaffEmail(request({ email: "  Jude.Nitram@Example.com " }), ports, NOW);
    expect(await answer(response)).toEqual({ status: 200, body: { staff: true } });
    expect(ports.findUserByEmail).toHaveBeenCalledWith("jude.nitram@example.com");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("answers false for nobody, a Deleted user, or a user whose access is cut off; a cut-off still ahead is still active", async () => {
    expect(await answer(await handleStaffEmail(request({ email: "a@example.com" }), setup(null), NOW))).toEqual({ status: 200, body: { staff: false } });
    expect(await answer(await handleStaffEmail(request({ email: "a@example.com" }), setup(user({ isDeleted: true })), NOW))).toEqual({ status: 200, body: { staff: false } });
    expect(await answer(await handleStaffEmail(request({ email: "a@example.com" }), setup(user({ cutOffAt: new Date("2026-12-01T00:00:00Z") })), NOW))).toEqual({ status: 200, body: { staff: false } });
    expect(await answer(await handleStaffEmail(request({ email: "a@example.com" }), setup(user({ cutOffAt: new Date("2026-12-31T00:00:00Z") })), NOW))).toEqual({ status: 200, body: { staff: true } });
  });

  it("is for the Ecommerce System only, with its secret", async () => {
    const ports = setup(user(), "HRMS");
    expect((await handleStaffEmail(request({ email: "a@example.com" }, "HRMS"), ports, NOW)).status).toBe(401);
    expect((await handleStaffEmail(request({ email: "a@example.com" }, "Ecommerce", "wrong"), setup(), NOW)).status).toBe(401);
    expect((await handleStaffEmail(new Request("https://portal.test", { method: "POST", body: "{}" }), setup(), NOW)).status).toBe(401);
    expect(ports.findUserByEmail).not.toHaveBeenCalled();
  });

  it("refuses a body without a usable email", async () => {
    for (const body of [{}, { email: "" }, { email: 42 }, { email: "x".repeat(321) }, "nope"]) {
      expect((await handleStaffEmail(request(body), setup(), NOW)).status).toBe(400);
    }
  });

  it("fails closed when the directory is unavailable", async () => {
    const ports = { ...setup(), findUserByEmail: vi.fn(async () => { throw new Error("down"); }) };
    expect((await handleStaffEmail(request({ email: "a@example.com" }), ports, NOW)).status).toBe(503);
  });
});

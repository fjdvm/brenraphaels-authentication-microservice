import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyNeonWebhook = vi.fn();
const findUnique = vi.fn();
const sendMail = vi.fn();

vi.mock("@/lib/neon-auth/webhook", () => ({ verifyNeonWebhook }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { user: { findUnique } } }));
vi.mock("@/lib/email/smtp-transport", () => ({
  createSmtpTransport: () => ({ from: "Bren Raphael's <no-reply@example.com>", transport: { sendMail } }),
}));
vi.mock("@/lib/auth/reset-link", () => ({ resetLinkParams: (email: string) => ({ e: email, s: "signed" }) }));

const { POST } = await import("./route");

const event = (overrides: Record<string, unknown> = {}) => ({
  event_type: "send.magic_link",
  event_data: { link_type: "forget-password", token: "tok-1", link_url: "https://auth.example/x" },
  user: { email: "ana@example.com" },
  ...overrides,
});
const post = () => POST(new Request("https://portal.test/api/webhooks/neon-auth", { method: "POST", body: "{}" }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://portal.test");
  verifyNeonWebhook.mockResolvedValue(event());
  findUnique.mockResolvedValue({ firstName: "Ana", isDeleted: false });
  sendMail.mockResolvedValue({});
});

describe("the Neon Auth password-reset webhook", () => {
  it("sends the branded reset email to the User, linking the reset page with the token and signed Email", async () => {
    const response = await post();
    expect(response.status).toBe(204);
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe("ana@example.com");
    expect(mail.subject).toBe("Reset your Bren Raphael's portal password");
    const link = "https://portal.test/reset-password?token=tok-1&e=ana%40example.com&s=signed";
    expect(mail.text).toContain(link);
    expect(mail.html).toContain(`href="${link.replace(/&/g, "&amp;")}"`);
    expect(mail.html).toContain("Hello Ana,");
    expect(mail.html).toContain("background:#4A2373");
    expect(mail.html).toMatch(/src="https:\/\/[^"]+\/images\/email\/logo\.png"/);
  });

  it("rejects a request whose signature does not check out, and sends nothing", async () => {
    verifyNeonWebhook.mockRejectedValue(new Error("bad signature"));
    expect((await post()).status).toBe(400);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("rejects other events and link types", async () => {
    verifyNeonWebhook.mockResolvedValue(event({ event_type: "send.otp" }));
    expect((await post()).status).toBe(400);
    verifyNeonWebhook.mockResolvedValue(event({ event_data: { link_type: "email-verification", token: "t" } }));
    expect((await post()).status).toBe(400);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("sends nothing to an Email with no portal User, or a Deleted one, and answers the same", async () => {
    findUnique.mockResolvedValue(null);
    expect((await post()).status).toBe(204);
    findUnique.mockResolvedValue({ firstName: "Ana", isDeleted: true });
    expect((await post()).status).toBe(204);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("fails loudly when the email cannot be sent, so Neon reports the reset as failed", async () => {
    sendMail.mockRejectedValue(new Error("smtp down"));
    expect((await post()).status).toBe(500);
  });
});

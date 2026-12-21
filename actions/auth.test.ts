import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  queryRaw: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  signInEmail: vi.fn(),
  getSession: vi.fn(),
  replacePassword: vi.fn(),
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  signOut: vi.fn(),
  record: vi.fn(),
  currentSessionId: vi.fn(),
  revokeHandles: vi.fn(),
  redirect: vi.fn((destination: string) => {
    throw new Error(`redirect:${destination}`);
  }),
  address: vi.fn<() => Promise<string | null>>(),
  clock: new Date("2026-12-08T10:00:00Z"),
  limiter: null as null | import("@/lib/auth/attempt-limit").AttemptLimiter,
}));

// The attempt limit runs on an in-memory store with a test clock (ticket #372).
vi.mock("@/lib/auth/attempt-limit.server", () => ({
  attemptLimiter: {
    attempt: (...args: Parameters<import("@/lib/auth/attempt-limit").AttemptLimiter["attempt"]>) => mocks.limiter!.attempt(...args),
    release: (...args: Parameters<import("@/lib/auth/attempt-limit").AttemptLimiter["release"]>) => mocks.limiter!.release(...args),
    clear: (...args: Parameters<import("@/lib/auth/attempt-limit").AttemptLimiter["clear"]>) => mocks.limiter!.clear(...args),
  },
}));
vi.mock("@/lib/auth/client-address.server", () => ({ clientAddress: () => mocks.address() }));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $queryRaw: mocks.queryRaw,
    user: {
      findUnique: mocks.findUnique,
      update: mocks.update,
      updateMany: mocks.updateMany,
    },
  },
}));

vi.mock("@/lib/auth/server", () => ({
  auth: {
    signIn: { email: mocks.signInEmail },
    signOut: mocks.signOut,
    getSession: mocks.getSession,
    requestPasswordReset: mocks.requestPasswordReset,
    resetPassword: mocks.resetPassword,
  },
}));

vi.mock("@/lib/auth/identity-provisioner", () => ({
  createNeonAuthCredentialIssuer: () => ({ replacePassword: mocks.replacePassword }),
}));

vi.mock("@/lib/auth/session", () => ({
  requirePasswordChangeUser: vi.fn(),
  getPortalUser: vi.fn(),
}));

vi.mock("@/lib/audit/audit-logs.server", () => ({ recordAuditEvent: mocks.record }));

vi.mock("@/lib/integrations/revocation.server", () => ({
  currentCentralSessionId: mocks.currentSessionId,
  revokeIntegrationHandles: mocks.revokeHandles,
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));

import {
  changePasswordAction,
  forgotPasswordAction,
  loginAction,
  logoutAction,
  resetPasswordAction,
} from "./auth";
import { getPortalUser, requirePasswordChangeUser } from "@/lib/auth/session";
import { createAttemptLimiter, createMemoryAttemptStore } from "@/lib/auth/attempt-limit";

beforeEach(() => {
  mocks.clock = new Date("2026-12-08T10:00:00Z");
  mocks.limiter = createAttemptLimiter(createMemoryAttemptStore(), () => mocks.clock);
  mocks.address.mockResolvedValue("203.0.113.9");
});
const advance = (seconds: number) => { mocks.clock = new Date(mocks.clock.getTime() + seconds * 1000); };
import { resetLinkParams } from "@/lib/auth/reset-link";
import {
  RETURN_INTENT_TTL_MS,
  checkReturnIntent,
  issueReturnIntent,
} from "@/lib/integrations/return-intent";

const validForm = (username = "2026-admin-001", password = "password") => {
  const form = new FormData();
  form.set("username", username);
  form.set("password", password);
  return form;
};

describe("loginAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findUnique.mockResolvedValue({
      id: "admin-id",
      email: "admin@example.com",
      isDeleted: false,
      mustChangePassword: false,
    });
    mocks.signInEmail.mockResolvedValue({ error: null });
    mocks.signOut.mockResolvedValue({ error: null });
  });

  it("matches Username without regard to case and signs in using the linked Email", async () => {
    await expect(loginAction({ error: null }, validForm())).rejects.toThrow(
      "redirect:/",
    );

    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { username: "2026-ADMIN-001" },
      select: { id: true, email: true, isDeleted: true, cutOffAt: true, mustChangePassword: true },
    });
    expect(mocks.signInEmail).toHaveBeenCalledWith({
      email: "admin@example.com",
      password: "password",
    });
  });

  it.each([
    ["unknown Username", null, { error: null }],
    ["Deleted User", { id: "d", email: "deleted@example.com", isDeleted: true, mustChangePassword: false }, { error: null }],
    ["Disabled User", { id: "x", email: "cut@example.com", isDeleted: false, cutOffAt: new Date(Date.now() - 1000), mustChangePassword: false }, { error: null }],
    ["wrong password", { id: "w", email: "admin@example.com", isDeleted: false, mustChangePassword: false }, { error: { message: "invalid" } }],
  ])("returns the same error for a %s", async (_case, user, signInResult) => {
    mocks.findUnique.mockResolvedValue(user);
    mocks.signInEmail.mockResolvedValue(signInResult);

    await expect(loginAction({ error: null }, validForm())).resolves.toEqual({
      error: "Invalid credentials",
    });
  });

  it("records a successful login with the signed-in User as actor", async () => {
    await expect(loginAction({ error: null }, validForm())).rejects.toThrow();

    expect(mocks.record).toHaveBeenCalledWith({
      action: "auth.login",
      outcome: "SUCCESS",
      actorId: "admin-id",
      targetUserId: "admin-id",
    });
  });

  it("records a failed login without claiming an actor, and without the password", async () => {
    mocks.signInEmail.mockResolvedValue({ error: { message: "invalid" } });

    await loginAction({ error: null }, validForm("2026-admin-001", "s3cret-pw"));

    expect(mocks.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "auth.login",
        outcome: "FAILURE",
        targetUserId: "admin-id",
      }),
    );
    const event = mocks.record.mock.calls[0][0];
    expect(event.actorId).toBeUndefined();
    expect(JSON.stringify(event)).not.toContain("s3cret-pw");
  });

  it("records a failed login for an unknown Username with no target", async () => {
    mocks.findUnique.mockResolvedValue(null);

    await loginAction({ error: null }, validForm());

    const event = mocks.record.mock.calls[0][0];
    expect(event).toMatchObject({ action: "auth.login", outcome: "FAILURE" });
    expect(event.actorId).toBeUndefined();
    expect(event.targetUserId).toBeUndefined();
  });

  it("sends a User awaiting first login to change their password", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "new-id",
      email: "new.user@example.com",
      isDeleted: false,
      mustChangePassword: true,
    });

    await expect(loginAction({ error: null }, validForm())).rejects.toThrow(
      "redirect:/change-password",
    );
  });

  it("ends the Neon Auth session and returns the User to login", async () => {
    await expect(logoutAction()).rejects.toThrow("redirect:/login");

    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it("revokes the integration handles of the session it signs out, only when sign-out worked", async () => {
    mocks.currentSessionId.mockResolvedValue("neon-session-1");

    await expect(logoutAction()).rejects.toThrow("redirect:/login");
    expect(mocks.revokeHandles).toHaveBeenCalledWith("neon-session-1");

    mocks.revokeHandles.mockClear();
    mocks.signOut.mockResolvedValue({ error: { message: "boom" } });
    await expect(logoutAction()).rejects.toThrow("redirect:/login");
    expect(mocks.revokeHandles).not.toHaveBeenCalled();
  });

  it("records the logout outcome against the signed-in User", async () => {
    vi.mocked(getPortalUser).mockResolvedValue({ id: "admin-id" } as never);

    await expect(logoutAction()).rejects.toThrow("redirect:/login");
    expect(mocks.record).toHaveBeenCalledWith({
      action: "auth.logout",
      outcome: "SUCCESS",
      actorId: "admin-id",
      targetUserId: "admin-id",
    });

    mocks.signOut.mockResolvedValue({ error: { message: "boom" } });
    await expect(logoutAction()).rejects.toThrow("redirect:/login");
    expect(mocks.record).toHaveBeenLastCalledWith(
      expect.objectContaining({ action: "auth.logout", outcome: "FAILURE" }),
    );
  });
});

describe("loginAction attempt limit", () => {
  const user = { id: "alice-id", email: "alice@example.com", isDeleted: false, mustChangePassword: false };
  const wrong = () => loginAction({ error: null }, validForm("2026-alice-001", "wr0ng-pw"));
  const limited = { error: "Too many attempts. Try again in 15 minutes.", retryAfterSeconds: 900 };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findUnique.mockResolvedValue(user);
    mocks.signInEmail.mockResolvedValue({ error: { message: "invalid" } });
  });

  it("refuses the sixth failure from one address for one Username without trying the password", async () => {
    for (let i = 0; i < 5; i += 1) expect(await wrong()).toEqual({ error: "Invalid credentials" });
    mocks.signInEmail.mockClear();
    mocks.findUnique.mockClear();

    expect(await wrong()).toEqual(limited);
    expect(mocks.signInEmail).not.toHaveBeenCalled();
    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenLastCalledWith({ action: "auth.login", outcome: "FAILURE", detail: "Too many attempts" });
    expect(JSON.stringify(mocks.record.mock.calls.at(-1))).not.toContain("wr0ng-pw");
  });

  it("still tries the same Username from another address", async () => {
    for (let i = 0; i < 5; i += 1) await wrong();
    mocks.address.mockResolvedValue("198.51.100.7");
    mocks.signInEmail.mockClear();

    expect(await wrong()).toEqual({ error: "Invalid credentials" });
    expect(mocks.signInEmail).toHaveBeenCalledOnce();
  });

  it("limits an unknown Username the same way, so nothing can be probed", async () => {
    mocks.findUnique.mockResolvedValue(null);
    for (let i = 0; i < 5; i += 1) expect(await wrong()).toEqual({ error: "Invalid credentials" });
    expect(await wrong()).toEqual(limited);
  });

  it("does not count a refused attempt, and the right password works once the window ends", async () => {
    for (let i = 0; i < 5; i += 1) await wrong();
    advance(899);
    expect(await wrong()).toEqual({ error: "Too many attempts. Try again in 1 minute.", retryAfterSeconds: 1 });
    advance(1);

    mocks.signInEmail.mockResolvedValue({ error: null });
    await expect(loginAction({ error: null }, validForm("2026-alice-001", "right-pw"))).rejects.toThrow("redirect:/");
  });

  it("clears the pair after a successful sign-in", async () => {
    for (let i = 0; i < 4; i += 1) await wrong();
    mocks.signInEmail.mockResolvedValueOnce({ error: null });
    await expect(loginAction({ error: null }, validForm("2026-alice-001", "right-pw"))).rejects.toThrow("redirect:/");

    for (let i = 0; i < 5; i += 1) expect(await wrong()).toEqual({ error: "Invalid credentials" });
    expect(await wrong()).toEqual(limited);
  });

  it("refuses the 21st failure from one address across Usernames", async () => {
    for (let i = 0; i < 20; i += 1) {
      await loginAction({ error: null }, validForm(`2026-user-${String(i).padStart(3, "0")}`, "wr0ng-pw"));
    }
    expect(await loginAction({ error: null }, validForm("2026-user-999", "wr0ng-pw"))).toEqual(limited);
  });

  it("records spread-out guessing on one Username once, without refusing it", async () => {
    for (let i = 0; i < 51; i += 1) {
      mocks.address.mockResolvedValue(`198.51.100.${i}`);
      expect(await wrong()).toEqual({ error: "Invalid credentials" });
    }
    const warnings = mocks.record.mock.calls.filter(([event]) => event.detail === "Many failed sign-ins for this Username");
    expect(warnings).toEqual([[{ action: "auth.login", outcome: "FAILURE", targetUserId: "alice-id", detail: "Many failed sign-ins for this Username" }]]);
  });

  it("lets at most five of many simultaneous guesses reach Neon Auth", async () => {
    mocks.signInEmail.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { error: { message: "invalid" } };
    });
    await Promise.all(Array.from({ length: 20 }, () => wrong()));
    expect(mocks.signInEmail).toHaveBeenCalledTimes(5);
  });

  it("does not use up the address limit with successful sign-ins", async () => {
    mocks.signInEmail.mockResolvedValue({ error: null });
    for (let i = 0; i < 25; i += 1) {
      await expect(loginAction({ error: null }, validForm(`2026-user-${String(i).padStart(3, "0")}`, "right-pw"))).rejects.toThrow("redirect:/");
    }
    mocks.signInEmail.mockResolvedValue({ error: { message: "invalid" } });
    expect(await wrong()).toEqual({ error: "Invalid credentials" });
  });

  it("limits requests with no client address in one shared bucket", async () => {
    mocks.address.mockResolvedValue(null);
    for (let i = 0; i < 5; i += 1) await wrong();
    expect(await wrong()).toEqual(limited);
  });

  it("does not count a form that fails validation", async () => {
    for (let i = 0; i < 10; i += 1) await loginAction({ error: null }, validForm("", ""));
    expect(await wrong()).toEqual({ error: "Invalid credentials" });
  });
});

describe("changePasswordAction", () => {
  const validPasswordChange = (overrides: Record<string, string> = {}) => {
    const form = new FormData();
    form.set("password", "New-passw0rd");
    form.set("confirmation", "New-passw0rd");
    for (const [name, value] of Object.entries(overrides)) form.set(name, value);
    return form;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requirePasswordChangeUser).mockResolvedValue({
      id: "portal-user",
      username: "2026-ADMIN-001",
      firstName: "Jude",
      lastName: "Nitram",
      email: "admin@example.com",
      mustChangePassword: true,
      isAdministrator: true,
      roleName: "Admin",
    });
    mocks.getSession.mockResolvedValue({ data: { user: { id: "neon-user" }, session: { id: "this-session" } } });
    mocks.replacePassword.mockResolvedValue(undefined);
    mocks.update.mockResolvedValue({});
  });

  it.each([
    ["a password under eight characters", { password: "short", confirmation: "short" }, "Use at least 8 characters."],
    ["a password without an uppercase letter", { password: "passw0rd!", confirmation: "passw0rd!" }, "Add at least one uppercase letter."],
    ["a password without a number", { password: "Password!", confirmation: "Password!" }, "Add at least one number."],
    ["a password without a special character", { password: "Passw0rd1", confirmation: "Passw0rd1" }, "Add at least one special character."],
    ["mismatched passwords", { confirmation: "different-password" }, "The new passwords don't match."],
  ])("rejects %s", async (_case, fields, error) => {
    await expect(
      changePasswordAction({ error: null }, validPasswordChange(fields)),
    ).resolves.toEqual({ error });

    expect(mocks.replacePassword).not.toHaveBeenCalled();
  });

  it("refuses when the password can't be saved, and keeps the User awaiting first login", async () => {
    mocks.replacePassword.mockRejectedValue(new Error("db down"));

    await expect(
      changePasswordAction({ error: null }, validPasswordChange()),
    ).resolves.toEqual({ error: "Your password couldn't be saved. Try again." });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("refuses when there is no central session", async () => {
    mocks.getSession.mockResolvedValue({ data: null });

    await expect(
      changePasswordAction({ error: null }, validPasswordChange()),
    ).resolves.toEqual({ error: "Your password couldn't be saved. Try again." });
    expect(mocks.replacePassword).not.toHaveBeenCalled();
  });

  it("records password-change success and failure without passwords", async () => {
    mocks.replacePassword.mockRejectedValueOnce(new Error("db down"));
    await changePasswordAction({ error: null }, validPasswordChange());
    expect(mocks.record).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: "auth.password_change",
        outcome: "FAILURE",
        actorId: "portal-user",
      }),
    );

    await expect(
      changePasswordAction({ error: null }, validPasswordChange()),
    ).rejects.toThrow("redirect:/");
    expect(mocks.record).toHaveBeenLastCalledWith({
      action: "auth.password_change",
      outcome: "SUCCESS",
      actorId: "portal-user",
      targetUserId: "portal-user",
    });
    expect(JSON.stringify(mocks.record.mock.calls)).not.toMatch(/temporary-password|new-password/);
  });

  it("does not record password-change success when the status update fails", async () => {
    mocks.update.mockRejectedValue(new Error("db down"));

    await expect(
      changePasswordAction({ error: null }, validPasswordChange()),
    ).rejects.toThrow("db down");

    expect(mocks.record).not.toHaveBeenCalled();
  });

  it("marks the User Active, revokes other sessions but keeps this one, and opens the portal", async () => {
    await expect(
      changePasswordAction({ error: null }, validPasswordChange()),
    ).rejects.toThrow("redirect:/");

    expect(mocks.replacePassword).toHaveBeenCalledWith("neon-user", "New-passw0rd", {
      keepSessionId: "this-session",
    });
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "portal-user" },
      data: { mustChangePassword: false },
    });
  });
});

describe("forgotPasswordAction", () => {
  const formFor = (email: string) => {
    const form = new FormData();
    form.set("email", email);
    return form;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = "https://portal.example.test";
    process.env.NEON_AUTH_COOKIE_SECRET = "a-test-secret-that-is-at-least-thirty-two-characters";
    mocks.requestPasswordReset.mockResolvedValue({ error: null });
  });

  it("requests a reset only for an active User and signs the return Email", async () => {
    mocks.findUnique.mockResolvedValue({ id: "person-id", isDeleted: false, cutOffAt: null });

    await expect(
      forgotPasswordAction({ error: null }, formFor("PERSON@EXAMPLE.TEST")),
    ).resolves.toEqual({
      error: null,
      message: "A reset link is on its way to person@example.test. It expires in 15 minutes.",
    });

    const expected = resetLinkParams("person@example.test");
    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { email: "person@example.test" },
      select: { id: true, isDeleted: true, cutOffAt: true },
    });
    expect(mocks.record).toHaveBeenCalledWith({
      action: "auth.password_reset_request",
      outcome: "SUCCESS",
      targetUserId: "person-id",
    });
    expect(mocks.requestPasswordReset).toHaveBeenCalledWith({
      email: "person@example.test",
      redirectTo: `https://portal.example.test/reset-password?e=person%40example.test&s=${expected.s}`,
    });
  });

  it.each([
    [null, "No User for that Email"],
    [{ id: "gone-id", isDeleted: true, cutOffAt: null }, "Deleted User"],
  ])("says no account uses the Email, and sends nothing, for an unknown or Deleted Email (%#)", async (user, detail) => {
    mocks.findUnique.mockResolvedValue(user);

    await expect(forgotPasswordAction({ error: null }, formFor("person@example.test"))).resolves.toEqual({
      error: "No account uses this email. Check it or contact your administrator.",
    });

    expect(mocks.requestPasswordReset).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "auth.password_reset_request", outcome: "FAILURE", detail }),
    );
  });

  it("says the account is not active, and sends nothing, for a Disabled User", async () => {
    mocks.findUnique.mockResolvedValue({ id: "off-id", isDeleted: false, cutOffAt: new Date(Date.now() - 60_000) });

    await expect(forgotPasswordAction({ error: null }, formFor("person@example.test"))).resolves.toEqual({
      error: "This account is not active. Contact your administrator.",
    });

    expect(mocks.requestPasswordReset).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenCalledWith({
      action: "auth.password_reset_request",
      outcome: "FAILURE",
      targetUserId: "off-id",
      detail: "Disabled User",
    });
  });

  it("still sends a link before a cut-off that lies in the future", async () => {
    mocks.findUnique.mockResolvedValue({ id: "person-id", isDeleted: false, cutOffAt: new Date(Date.now() + 86_400_000) });
    await expect(forgotPasswordAction({ error: null }, formFor("person@example.test")))
      .resolves.toMatchObject({ error: null });
    expect(mocks.requestPasswordReset).toHaveBeenCalled();
  });

  it.each([
    ["rejects", () => mocks.requestPasswordReset.mockRejectedValue(new Error("provider unavailable"))],
    ["errors", () => mocks.requestPasswordReset.mockResolvedValue({ error: { message: "down" } })],
  ])("says the link could not be sent when the email provider %s", async (_name, arrange) => {
    mocks.findUnique.mockResolvedValue({ id: "person-id", isDeleted: false, cutOffAt: null });
    arrange();
    await expect(forgotPasswordAction({ error: null }, formFor("person@example.test")))
      .resolves.toEqual({ error: "We couldn't send the reset link. Try again." });
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({
      action: "auth.password_reset_request", outcome: "FAILURE",
    }));
  });

});

describe("resetPasswordAction", () => {
  const validReset = (overrides: Record<string, string> = {}) => {
    const form = new FormData();
    form.set("token", "valid-reset-token");
    form.set("password", "New-passw0rd");
    form.set("confirmation", "New-passw0rd");
    for (const [name, value] of Object.entries(overrides)) form.set(name, value);
    return form;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEON_AUTH_COOKIE_SECRET = "a-test-secret-that-is-at-least-thirty-two-characters";
    mocks.resetPassword.mockResolvedValue({ error: null });
    mocks.updateMany.mockResolvedValue({ count: 1 });
    mocks.findUnique.mockResolvedValue({ id: "person-id" });
    mocks.queryRaw.mockResolvedValue([{ id: "person-id", email: "person@example.test", isDeleted: false }]);
  });

  it("shows a clear error when Neon Auth rejects an expired or invalid token", async () => {
    mocks.resetPassword.mockResolvedValue({ error: { message: "expired" } });

    await expect(
      resetPasswordAction({ error: null }, validReset()),
    ).resolves.toEqual({
      error: "This reset link is invalid or has expired. Request a new one.",
    });

    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("shows the same clear error for a missing token", async () => {
    const form = validReset();
    form.delete("token");

    await expect(resetPasswordAction({ error: null }, form)).resolves.toEqual({
      error: "This reset link is invalid or has expired. Request a new one.",
    });

    expect(mocks.resetPassword).not.toHaveBeenCalled();
    expect(mocks.updateMany).not.toHaveBeenCalled();
  });

  it("sets a new password, activates the signed User, and returns to login", async () => {
    const email = "person@example.test";
    const { e, s } = resetLinkParams(email);

    await expect(
      resetPasswordAction({ error: null }, validReset({ e, s })),
    ).rejects.toThrow("redirect:/login?reset=1");

    expect(mocks.resetPassword).toHaveBeenCalledWith({
      newPassword: "New-passw0rd",
      token: "valid-reset-token",
    });
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "person-id", isDeleted: false },
      data: { mustChangePassword: false },
    });
    expect(mocks.record).toHaveBeenCalledWith({
      action: "auth.password_reset",
      outcome: "SUCCESS",
      actorId: "person-id",
      targetUserId: "person-id",
    });
    expect(JSON.stringify(mocks.record.mock.calls)).not.toMatch(/valid-reset-token|new-password/);
  });

  it.each([{ rows: [] }, { rows: [{ id: "person-id", email: "person@example.test", isDeleted: true }] }])(
    "rejects an expired, consumed or Deleted User's token before changing credentials",
    async ({ rows }) => {
      mocks.queryRaw.mockResolvedValue(rows);
      await expect(resetPasswordAction({ error: null }, validReset())).resolves.toEqual({
        error: "This reset link is invalid or has expired. Request a new one.",
      });
      expect(mocks.resetPassword).not.toHaveBeenCalled();
      expect(mocks.updateMany).not.toHaveBeenCalled();
    },
  );

  it("does not activate another User when a valid signature is paired with someone else's token", async () => {
    const { e, s } = resetLinkParams("someone-else@example.test");
    await expect(resetPasswordAction({ error: null }, validReset({ e, s })))
      .rejects.toThrow("redirect:/login?reset=1");
    expect(mocks.updateMany).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenCalledWith(expect.objectContaining({
      action: "auth.password_reset", outcome: "SUCCESS", actorId: undefined,
    }));
  });

  it("records a failed reset against the signed User without an actor", async () => {
    mocks.resetPassword.mockResolvedValue({ error: { message: "expired" } });
    const { e, s } = resetLinkParams("person@example.test");

    await resetPasswordAction({ error: null }, validReset({ e, s }));

    const event = mocks.record.mock.calls[0][0];
    expect(event).toMatchObject({
      action: "auth.password_reset",
      outcome: "FAILURE",
      targetUserId: "person-id",
    });
    expect(event.actorId).toBeUndefined();
    expect(JSON.stringify(event)).not.toContain("valid-reset-token");
  });

  it.each([
    ["a tampered signature", { e: "person@example.test", s: "tampered" }],
    ["a missing signature", {}],
  ])("resets the password but does not change User status for %s", async (_case, fields) => {
    await expect(
      resetPasswordAction(
        { error: null },
        validReset(fields),
      ),
    ).rejects.toThrow("redirect:/login?reset=1");

    expect(mocks.updateMany).not.toHaveBeenCalled();
  });
});

describe("password reset attempt limit", () => {
  const forgotForm = (email: string) => {
    const form = new FormData();
    form.set("email", email);
    return form;
  };
  const resetForm = () => {
    const form = new FormData();
    form.set("token", "a-guessed-reset-token");
    form.set("password", "New-passw0rd");
    form.set("confirmation", "New-passw0rd");
    return form;
  };
  const sent = (email: string) => ({ error: null, message: `A reset link is on its way to ${email}. It expires in 15 minutes.` });

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_APP_URL = "https://portal.example.test";
    process.env.NEON_AUTH_COOKIE_SECRET = "a-test-secret-that-is-at-least-thirty-two-characters";
    mocks.requestPasswordReset.mockResolvedValue({ error: null });
    mocks.findUnique.mockResolvedValue({ id: "person-id", isDeleted: false, cutOffAt: null });
    mocks.resetPassword.mockResolvedValue({ error: { message: "invalid" } });
    mocks.queryRaw.mockResolvedValue([]);
  });

  it("refuses the sixth reset request from one address in an hour", async () => {
    for (let i = 0; i < 5; i += 1) expect(await forgotPasswordAction({ error: null }, forgotForm(`p${i}@example.test`))).toEqual(sent(`p${i}@example.test`));
    mocks.requestPasswordReset.mockClear();

    expect(await forgotPasswordAction({ error: null }, forgotForm("p9@example.test"))).toEqual({ error: "Too many attempts. Try again in 60 minutes.", retryAfterSeconds: 3600 });
    expect(mocks.requestPasswordReset).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenLastCalledWith({ action: "auth.password_reset_request", outcome: "FAILURE", detail: "Too many attempts" });
  });

  it("refuses a fourth request for one Email in an hour, with the wait", async () => {
    for (let i = 0; i < 3; i += 1) {
      mocks.address.mockResolvedValue(`198.51.100.${i}`);
      await forgotPasswordAction({ error: null }, forgotForm("person@example.test"));
    }
    mocks.address.mockResolvedValue("198.51.100.200");
    mocks.requestPasswordReset.mockClear();

    expect(await forgotPasswordAction({ error: null }, forgotForm("Person@Example.test"))).toEqual({ error: "Too many attempts. Try again in 60 minutes.", retryAfterSeconds: 3600 });
    expect(mocks.requestPasswordReset).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenLastCalledWith({ action: "auth.password_reset_request", outcome: "FAILURE", detail: "Too many attempts" });
  });

  it("does not count a reset request whose Email fails validation", async () => {
    for (let i = 0; i < 10; i += 1) await forgotPasswordAction({ error: null }, forgotForm("not-an-email"));
    expect(await forgotPasswordAction({ error: null }, forgotForm("person@example.test"))).toEqual(sent("person@example.test"));
  });

  it("refuses the 11th reset attempt from one address without checking the token", async () => {
    const invalid = { error: "This reset link is invalid or has expired. Request a new one." };
    for (let i = 0; i < 10; i += 1) expect(await resetPasswordAction({ error: null }, resetForm())).toEqual(invalid);
    mocks.queryRaw.mockClear();
    mocks.resetPassword.mockClear();

    expect(await resetPasswordAction({ error: null }, resetForm())).toEqual({ error: "Too many attempts. Try again in 15 minutes.", retryAfterSeconds: 900 });
    expect(mocks.queryRaw).not.toHaveBeenCalled();
    expect(mocks.resetPassword).not.toHaveBeenCalled();
    expect(mocks.record).toHaveBeenLastCalledWith({ action: "auth.password_reset", outcome: "FAILURE", detail: "Too many attempts" });
    expect(JSON.stringify(mocks.record.mock.calls.at(-1))).not.toContain("a-guessed-reset-token");
  });

  it("does not count a reset form with no token", async () => {
    const empty = new FormData();
    for (let i = 0; i < 12; i += 1) await resetPasswordAction({ error: null }, empty);
    mocks.queryRaw.mockClear();
    await resetPasswordAction({ error: null }, resetForm());
    expect(mocks.queryRaw).toHaveBeenCalled();
  });
});

describe("returning to a System after central login", () => {
  const request = {
    system: "CRMS",
    redirectUri: "https://crms.example.com/auth/callback",
    state: "correlation-state-0123456789",
    codeChallenge: "a".repeat(43),
  };
  const redirectsTo = (destination: string) => new Error(`redirect:${destination}`);
  const authorizePath = (token: string) => {
    const check = checkReturnIntent(token);
    if (check.status !== "valid") throw new Error("test token should be valid");
    return check.authorizePath;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEON_AUTH_COOKIE_SECRET = "a-test-secret-that-is-at-least-thirty-two-characters";
    mocks.findUnique.mockResolvedValue({
      id: "admin-id",
      email: "admin@example.com",
      isDeleted: false,
      mustChangePassword: false,
    });
    mocks.signInEmail.mockResolvedValue({ error: null });
    mocks.getSession.mockResolvedValue({ data: { user: { id: "neon-user" }, session: { id: "this-session" } } });
    mocks.replacePassword.mockResolvedValue(undefined);
    mocks.update.mockResolvedValue({});
    vi.mocked(requirePasswordChangeUser).mockResolvedValue({
      id: "portal-user",
      username: "2026-ADMIN-001",
      firstName: "Jude",
      lastName: "Nitram",
      email: "admin@example.com",
      mustChangePassword: true,
      isAdministrator: false,
      roleName: "Staff/Employee",
    });
  });

  const loginWith = (token?: string) => {
    const form = validForm();
    if (token !== undefined) form.set("ri", token);
    return loginAction({ error: null }, form);
  };

  const changeWith = (token?: string) => {
    const form = new FormData();
    form.set("password", "New-passw0rd");
    form.set("confirmation", "New-passw0rd");
    if (token !== undefined) form.set("ri", token);
    return changePasswordAction({ error: null }, form);
  };

  // The authorize endpoint answers with a cross-origin 302 to the System, which a Server
  // Action redirect can't follow (it renders "This page couldn't load"), so the action hands
  // the path back for the form to open with a full-page navigation.
  it("resumes the original System request after a successful login with a full-page navigation", async () => {
    const token = issueReturnIntent(request);

    await expect(loginWith(token)).resolves.toEqual({ error: null, navigateTo: authorizePath(token) });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("carries the request through the mandatory password change, then resumes it", async () => {
    const token = issueReturnIntent(request);
    mocks.findUnique.mockResolvedValue({
      id: "new-id",
      email: "new.user@example.com",
      isDeleted: false,
      mustChangePassword: true,
    });

    await expect(loginWith(token)).rejects.toThrow(
      redirectsTo(`/change-password?ri=${encodeURIComponent(token)}`),
    );
    await expect(changeWith(token)).resolves.toEqual({ error: null, navigateTo: authorizePath(token) });
    expect(mocks.update).toHaveBeenCalledWith({
      where: { id: "portal-user" },
      data: { mustChangePassword: false },
    });
  });

  it("does not resume before the password change has actually succeeded", async () => {
    mocks.replacePassword.mockRejectedValue(new Error("db down"));

    await expect(changeWith(issueReturnIntent(request))).resolves.toEqual({
      error: "Your password couldn't be saved. Try again.",
    });
  });

  it("falls back to the ordinary portal when there is no System request", async () => {
    await expect(loginWith()).rejects.toThrow(redirectsTo("/"));
    await expect(changeWith()).rejects.toThrow(redirectsTo("/"));
  });

  it.each([
    ["a tampered token", () => `${issueReturnIntent(request).split(".")[0]}.AAAA`],
    ["an arbitrary URL", () => "https://evil.example.com/phish"],
    ["a protocol-relative URL", () => "//evil.example.com"],
    ["an expired token", () => issueReturnIntent(request, new Date(Date.now() - RETURN_INTENT_TTL_MS - 1000))],
  ])("never follows %s: login still succeeds and lands on the portal", async (_name, token) => {
    await expect(loginWith(token())).rejects.toThrow(redirectsTo("/"));
    await expect(changeWith(token())).rejects.toThrow(redirectsTo("/"));
  });

  it("drops an unusable request but still sends a User awaiting first login to change their password", async () => {
    mocks.findUnique.mockResolvedValue({
      id: "new-id",
      email: "new.user@example.com",
      isDeleted: false,
      mustChangePassword: true,
    });

    await expect(loginWith("//evil.example.com")).rejects.toThrow(redirectsTo("/change-password"));
  });

  it("keeps rejecting wrong credentials without leaking the request", async () => {
    mocks.signInEmail.mockResolvedValue({ error: { message: "bad" } });

    await expect(loginWith(issueReturnIntent(request))).resolves.toEqual({
      error: "Invalid credentials",
    });
  });
});

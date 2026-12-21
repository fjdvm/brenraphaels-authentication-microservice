"use server";

import { redirect } from "next/navigation";

import { isRefused } from "@/lib/access-cutoff/rule";
import { recordAuditEvent } from "@/lib/audit/audit-logs.server";
import { attemptRules, tooManyAttemptsMessage } from "@/lib/auth/attempt-limit";
import { attemptLimiter } from "@/lib/auth/attempt-limit.server";
import { clientAddress } from "@/lib/auth/client-address.server";
import { createNeonAuthCredentialIssuer } from "@/lib/auth/identity-provisioner";
import { resetLinkParams, verifyResetLinkEmail } from "@/lib/auth/reset-link";
import { auth } from "@/lib/auth/server";
import { getResetTokenUser } from "@/lib/auth/reset-token.server";
import { getPortalUser, requirePasswordChangeUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { currentCentralSessionId, revokeIntegrationHandles } from "@/lib/integrations/revocation.server";
import {
  RETURN_INTENT_PARAM,
  checkReturnIntent,
  withReturnIntent,
} from "@/lib/integrations/return-intent";
import {
  firstError,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  setFirstPasswordSchema,
} from "@/lib/validations/auth";

export type FormState = {
  error: string | null;
  message?: string | null;
  /**
   * The authorize path to open with a full-page navigation. The authorize endpoint answers
   * with a cross-origin 302 to the System, which a Server Action `redirect()` can't follow:
   * Next resolves it as an RSC navigation and shows "This page couldn't load".
   */
  navigateTo?: string;
  /** Set when an attempt limit refused: seconds until the form may be sent again. */
  retryAfterSeconds?: number;
};

const tooManyAttempts = (retryAfterSeconds: number): FormState => ({
  error: tooManyAttemptsMessage(retryAfterSeconds),
  retryAfterSeconds,
});

const INVALID_CREDENTIALS: FormState = { error: "Invalid credentials" };

/**
 * Where a System's pending sign-in request resumes, if the form still carries a good
 * one. An absent, tampered or expired intent is ignored: login and password change keep
 * working and land on the portal, and the System simply starts its request again.
 */
function resumeTarget(formData: FormData): { token: string | null; authorizePath: string | null } {
  const token = formData.get(RETURN_INTENT_PARAM)?.toString() ?? null;
  const check = checkReturnIntent(token);

  return check.status === "valid"
    ? { token, authorizePath: check.authorizePath }
    : { token: null, authorizePath: null };
}

export async function loginAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = loginSchema.safeParse({
    username: formData.get("username"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return INVALID_CREDENTIALS;
  }

  // Attempt limit (ticket #372): counted and decided before any lookup, so a refused
  // attempt never tries the password. A successful sign-in gives its attempt back.
  const rules = attemptRules.login({ address: await clientAddress(), username: parsed.data.username });
  const { decision, counts } = await attemptLimiter.attempt([rules.address, rules.pair, rules.username]);
  if (!decision.allowed) {
    await recordAuditEvent({ action: "auth.login", outcome: "FAILURE", detail: "Too many attempts" });
    return tooManyAttempts(decision.retryAfterSeconds);
  }

  const refuse = async (userId?: string): Promise<FormState> => {
    if (counts.get("login-username") === rules.username.max) {
      await recordAuditEvent({
        action: "auth.login",
        outcome: "FAILURE",
        targetUserId: userId,
        detail: "Many failed sign-ins for this Username",
      });
    }
    return INVALID_CREDENTIALS;
  };

  // Users sign in with their Username; Neon Auth signs in with the linked Email.
  const user = await prisma.user.findUnique({
    where: { username: parsed.data.username.toUpperCase() },
    select: { id: true, email: true, isDeleted: true, cutOffAt: true, mustChangePassword: true },
  });

  // Same message for unknown, Deleted, Disabled and wrong-password so a Username can't be probed.
  if (!user || isRefused(user, new Date())) {
    await recordAuditEvent({
      action: "auth.login",
      outcome: "FAILURE",
      targetUserId: user?.id,
      detail: user ? "Deleted or Disabled User" : "Unknown Username",
    });
    return refuse(user?.id);
  }

  const { error } = await auth.signIn.email({
    email: user.email,
    password: parsed.data.password,
  });

  // No actor on failure: the person was never authenticated.
  if (error) {
    await recordAuditEvent({
      action: "auth.login",
      outcome: "FAILURE",
      targetUserId: user.id,
      detail: "Incorrect password",
    });
    return refuse(user.id);
  }

  await attemptLimiter.clear(rules.pair);
  await attemptLimiter.release([rules.address, rules.username]);

  await recordAuditEvent({
    action: "auth.login",
    outcome: "SUCCESS",
    actorId: user.id,
    targetUserId: user.id,
  });

  const resume = resumeTarget(formData);

  if (user.mustChangePassword) {
    redirect(withReturnIntent("/change-password", resume.token));
  }

  if (resume.authorizePath) {
    return { error: null, navigateTo: resume.authorizePath };
  }

  redirect("/");
}

export async function logoutAction(): Promise<void> {
  const user = await getPortalUser();
  const centralSessionId = await currentCentralSessionId();
  const { error } = (await auth.signOut()) ?? {};

  if (!error) {
    await revokeIntegrationHandles(centralSessionId);
  }

  if (user) {
    await recordAuditEvent({
      action: "auth.logout",
      outcome: error ? "FAILURE" : "SUCCESS",
      actorId: user.id,
      targetUserId: user.id,
    });
  }

  redirect("/login");
}

export async function changePasswordAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requirePasswordChangeUser();

  const parsed = setFirstPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  });

  if (!parsed.success) {
    return { error: firstError(parsed.error) };
  }

  // Signing in just proved the Temporary password, and a must-change session reaches
  // nothing but this flow, so it isn't asked for again. Other devices are signed out;
  // this one stays signed in.
  try {
    const { data } = await auth.getSession({ query: { disableCookieCache: "true" } });
    if (!data?.user || !data.session) {
      throw new Error("No central session");
    }

    await createNeonAuthCredentialIssuer().replacePassword(data.user.id, parsed.data.password, {
      keepSessionId: data.session.id,
    });
  } catch (error) {
    console.error("Failed to set the first password:", error instanceof Error ? error.name : "unknown");
    await recordAuditEvent({
      action: "auth.password_change",
      outcome: "FAILURE",
      actorId: user.id,
      targetUserId: user.id,
      detail: "Password could not be saved",
    });
    return { error: "Your password couldn't be saved. Try again." };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { mustChangePassword: false },
  });

  await recordAuditEvent({
    action: "auth.password_change",
    outcome: "SUCCESS",
    actorId: user.id,
    targetUserId: user.id,
  });

  // The System's request resumes at the authorize endpoint, which rechecks the User's
  // eligibility and System access before any code is issued.
  const { authorizePath } = resumeTarget(formData);

  if (authorizePath) {
    return { error: null, navigateTo: authorizePath };
  }

  redirect("/");
}

export async function forgotPasswordAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return { error: firstError(parsed.error) };
  }

  const { email } = parsed.data;

  // Attempt limit (ticket #372). Both limits are shown, with the wait (owner's decision, 2026-12-21).
  // No-account tries count too, so one address can test at most 5 Emails an hour.
  const rules = attemptRules.forgot({ address: await clientAddress(), email });
  for (const candidate of [rules.address, rules.email]) {
    const { decision } = await attemptLimiter.attempt([candidate]);
    if (!decision.allowed) {
      await recordAuditEvent({ action: "auth.password_reset_request", outcome: "FAILURE", detail: "Too many attempts" });
      return tooManyAttempts(decision.retryAfterSeconds);
    }
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, isDeleted: true, cutOffAt: true },
  });

  // Owner's decision, 2026-12-21: say when no active account uses the Email, and never
  // send a link to an unknown, Deleted or Disabled account.
  if (!user || user.isDeleted) {
    await recordAuditEvent({
      action: "auth.password_reset_request",
      outcome: "FAILURE",
      targetUserId: user?.id,
      detail: user ? "Deleted User" : "No User for that Email",
    });
    return { error: "No account uses this email. Check it or contact your administrator." };
  }
  if (isRefused(user, new Date())) {
    await recordAuditEvent({
      action: "auth.password_reset_request",
      outcome: "FAILURE",
      targetUserId: user.id,
      detail: "Disabled User",
    });
    return { error: "This account is not active. Contact your administrator." };
  }

  const redirectTo = new URL("/reset-password", process.env.NEXT_PUBLIC_APP_URL);
  for (const [key, value] of Object.entries(resetLinkParams(email))) {
    redirectTo.searchParams.set(key, value);
  }

  let failed = false;
  try {
    const result = await auth.requestPasswordReset({ email, redirectTo: redirectTo.toString() });
    failed = Boolean(result?.error);
  } catch {
    failed = true;
  }

  await recordAuditEvent({
    action: "auth.password_reset_request",
    outcome: failed ? "FAILURE" : "SUCCESS",
    targetUserId: user.id,
  });

  if (failed) {
    return { error: "We couldn't send the reset link. Try again." };
  }

  return {
    error: null,
    message: `A reset link is on its way to ${email}. It expires in 15 minutes.`,
  };
}

export async function resetPasswordAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!formData.get("token")) {
    return { error: "This reset link is invalid or has expired. Request a new one." };
  }

  const parsed = resetPasswordSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirmation: formData.get("confirmation"),
  });

  if (!parsed.success) {
    return { error: firstError(parsed.error) };
  }

  // Attempt limit (ticket #372): counted and decided before the token is looked up or tried.
  const { address: perAddress } = attemptRules.reset({ address: await clientAddress() });
  const { decision } = await attemptLimiter.attempt([perAddress]);
  if (!decision.allowed) {
    await recordAuditEvent({ action: "auth.password_reset", outcome: "FAILURE", detail: "Too many attempts" });
    return tooManyAttempts(decision.retryAfterSeconds);
  }

  const tokenUser = await getResetTokenUser(parsed.data.token);
  if (!tokenUser || tokenUser.isDeleted) {
    return { error: "This reset link is invalid or has expired. Request a new one." };
  }

  // A signed Email must also belong to the token's actual owner.
  const email = verifyResetLinkEmail(
    formData.get("e")?.toString(),
    formData.get("s")?.toString(),
  );
  const target = email === tokenUser.email ? tokenUser : null;

  const { error } = await auth.resetPassword({
    newPassword: parsed.data.password,
    token: parsed.data.token,
  });

  if (error) {
    await recordAuditEvent({
      action: "auth.password_reset",
      outcome: "FAILURE",
      targetUserId: target?.id,
      detail: "Invalid or expired reset link",
    });
    return { error: "This reset link is invalid or has expired. Request a new one." };
  }

  // Completing a reset leaves the User Active, not Awaiting first login.
  if (target) {
    await prisma.user.updateMany({
      where: { id: target.id, isDeleted: false },
      data: { mustChangePassword: false },
    });
  }

  // Holding a valid reset token proves the User, so they are the actor when the link is signed.
  await recordAuditEvent({
    action: "auth.password_reset",
    outcome: "SUCCESS",
    actorId: target?.id,
    targetUserId: target?.id,
  });

  redirect("/login?reset=1");
}

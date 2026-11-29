import { resetLinkParams } from "@/lib/auth/reset-link";
import { prisma } from "@/lib/db/prisma";
import { buildPasswordResetEmail } from "@/lib/email/password-reset-email";
import { createSmtpTransport } from "@/lib/email/smtp-transport";
import { verifyNeonWebhook } from "@/lib/neon-auth/webhook";

export const maxDuration = 10;
export const runtime = "nodejs";

/**
 * Neon Auth's blocking `send.magic_link` webhook. Neon gives us the reset token and we send the password-reset email
 * ourselves, in the Bren Raphael's template, to the reset page with the signed Email the page needs. Only a portal User
 * who isn't Deleted gets one; anyone else gets nothing, with the same 204, so the reply never says who has an account.
 */
export async function POST(request: Request) {
  // The signature covers the original bytes, so parse only after verification.
  const rawBody = await request.text();

  let webhook;
  try {
    webhook = await verifyNeonWebhook(rawBody, request.headers);
  } catch {
    return Response.json({ error: "Invalid webhook request" }, { status: 400 });
  }

  if (webhook.event_type !== "send.magic_link") {
    return Response.json({ error: "Unsupported webhook event" }, { status: 400 });
  }

  const token = webhook.event_data?.token;
  const email = webhook.user?.email;
  if (webhook.event_data?.link_type !== "forget-password" || !token || !email) {
    return Response.json({ error: "Invalid magic-link event" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { firstName: true, isDeleted: true },
  });
  if (!user || user.isDeleted) return new Response(null, { status: 204 });

  const smtp = createSmtpTransport();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!smtp || !appUrl) {
    return Response.json({ error: "Email is not configured" }, { status: 500 });
  }

  const resetUrl = new URL("/reset-password", appUrl);
  resetUrl.searchParams.set("token", token);
  for (const [key, value] of Object.entries(resetLinkParams(email))) {
    resetUrl.searchParams.set(key, value);
  }

  try {
    await smtp.transport.sendMail({
      from: smtp.from,
      to: email,
      ...buildPasswordResetEmail({ firstName: user.firstName, resetUrl: resetUrl.toString() }),
    });
  } catch {
    return Response.json({ error: "Unable to send email" }, { status: 500 });
  }

  return new Response(null, { status: 204 });
}

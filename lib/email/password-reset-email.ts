import { EMAIL_TOKENS as t, emailParagraph, escapeHtml, renderEmailLayout } from "./brand-email";

/**
 * The Portal's password-reset email. Neon Auth hands us the reset token through its `send.magic_link` webhook and we
 * send this ourselves, so it uses the same template as every other Bren Raphael's email.
 */
export function buildPasswordResetEmail({ firstName, resetUrl }: { firstName: string; resetUrl: string }) {
  const intro = "We received a request to reset the password for your Bren Raphael's portal account. Use the button below to choose a new one.";
  const expiry = "The link works once and expires in 15 minutes.";
  const reason = "If you didn't ask to reset your password, you can safely ignore this email. Your password will not change.";

  const html = renderEmailLayout({
    preheader: "Choose a new password for your Bren Raphael's portal account.",
    eyebrow: "Portal",
    headline: "Reset your password",
    subtitle: expiry,
    greeting: `Hello ${firstName},`,
    content: emailParagraph(intro),
    button: { label: "Reset password", href: resetUrl },
    afterButtons: `<p style="margin:20px 0 0;font-family:${t.sans};font-size:12px;line-height:20px;color:${t.muted};">Or paste this link into your browser:<br><a href="${escapeHtml(resetUrl)}" style="color:${t.primary};word-break:break-all;">${escapeHtml(resetUrl)}</a></p>`,
    helpText: reason,
  });

  const text = [`Hello ${firstName},`, "", intro, "", `Reset password: ${resetUrl}`, "", expiry, "", reason].join("\n");

  return { subject: "Reset your Bren Raphael's portal password", html, text };
}

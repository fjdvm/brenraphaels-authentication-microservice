import nodemailer, { type Transporter } from "nodemailer";

import type { CredentialsMailer } from "@/lib/admin/user-provisioning";

import { emailPanel, emailParagraph, emailStrong, renderEmailLayout } from "./brand-email";

type CredentialsMessage = Parameters<CredentialsMailer["sendCredentials"]>[0];

/** The message a new User receives: their Username, Temporary password and where to sign in. */
export function buildCredentialsEmail(message: CredentialsMessage, loginUrl: string) {
  const { firstName, username, temporaryPassword, kind } = message;
  const intro =
    kind === "resend"
      ? "New sign-in details have been issued for your Bren Raphael's portal account. Your previous password no longer works."
      : "An account has been created for you on the Bren Raphael's portal.";
  const usernameNote = "Sign in with your Username (not your email address).";
  const passwordNote =
    "You will be asked to choose a new password straight after you sign in. The temporary password stops working once you have.";

  const text = [
    `Hello ${firstName},`,
    "",
    intro,
    "",
    `Username: ${username}`,
    `Temporary password: ${temporaryPassword}`,
    "",
    `Sign in at ${loginUrl} with your Username (not your email address).`,
    passwordNote,
  ].join("\n");

  const html = renderEmailLayout({
    preheader: intro,
    eyebrow: "Portal",
    headline: kind === "resend" ? "New sign-in details" : "Your sign-in details",
    subtitle: "Your Bren Raphael's portal account is ready to use.",
    greeting: `Hello ${firstName},`,
    content: [
      emailParagraph(intro),
      emailPanel("Your sign-in details", [
        `Username: ${emailStrong(username)}`,
        `Temporary password: ${emailStrong(temporaryPassword)}`,
      ]),
      emailParagraph(usernameNote),
    ].join("\n"),
    button: { label: "Sign in", href: loginUrl },
    helpText: passwordNote,
  });

  const subject =
    kind === "resend"
      ? "Your new Bren Raphael's portal sign-in details"
      : "Your Bren Raphael's portal sign-in details";

  return { subject, text, html };
}

export function createCredentialsMailer(options: {
  transport: Pick<Transporter, "sendMail">;
  from: string;
  loginUrl: string;
}): CredentialsMailer {
  return {
    async sendCredentials(message) {
      await options.transport.sendMail({
        from: options.from,
        to: message.to,
        ...buildCredentialsEmail(message, options.loginUrl),
      });
    },
  };
}

/** SMTP-backed mailer. Throws when the email configuration is incomplete, so the caller never claims delivery. */
export function createSmtpCredentialsMailer(): CredentialsMailer {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM, NEXT_PUBLIC_APP_URL } =
    process.env;

  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD || !EMAIL_FROM || !NEXT_PUBLIC_APP_URL) {
    return {
      async sendCredentials() {
        throw new Error("Email is not configured (SMTP_HOST, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM).");
      },
    };
  }

  const port = Number(SMTP_PORT ?? 587);

  return createCredentialsMailer({
    transport: nodemailer.createTransport({
      host: SMTP_HOST,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
      port,
      secure: port === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    }),
    from: EMAIL_FROM,
    loginUrl: new URL("/login", NEXT_PUBLIC_APP_URL).toString(),
  });
}

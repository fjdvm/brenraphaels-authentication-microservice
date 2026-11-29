import nodemailer from "nodemailer";

/** The Brevo SMTP transport every Portal email is sent with, or null when the email settings are incomplete. */
export function createSmtpTransport() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASSWORD || !EMAIL_FROM) return null;

  const port = Number(SMTP_PORT ?? 587);
  return {
    from: EMAIL_FROM,
    transport: nodemailer.createTransport({
      host: SMTP_HOST,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
      port,
      secure: port === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    }),
  };
}

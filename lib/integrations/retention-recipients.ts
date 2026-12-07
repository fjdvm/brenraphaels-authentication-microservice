import { safeEqual } from "./tokens";

export type RetentionRecipient = { email: string; name: string; role: string };

type Ports = {
  /** RETENTION_RECIPIENTS_SECRET; empty switches the endpoint off. */
  secret: string;
  listRecipients(now: Date): Promise<RetentionRecipient[]>;
};

/**
 * For the audit-logs retention job only (its ADR-0007): the Admin, CEO and VP Users its Deletion notices and overdue
 * reminders go to. Deleted and Deactivated Users are left out. Authenticated by a shared bearer secret.
 */
export async function handleRetentionRecipients(request: Request, ports: Ports): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  const token = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!ports.secret || !token || !safeEqual(token, ports.secret)) {
    return Response.json({ error: "invalid_client" }, { status: 401, headers });
  }
  try {
    return Response.json({ recipients: await ports.listRecipients(new Date()) }, { headers });
  } catch {
    return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers });
  }
}

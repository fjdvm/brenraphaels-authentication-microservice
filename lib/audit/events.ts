export type AuditOutcome = "SUCCESS" | "FAILURE";

/** Portal-side action identifiers; `audit-logs.ts` maps each to the service's Authentication catalog. */
export const AUDIT_ACTIONS = [
  "auth.login",
  "auth.logout",
  "auth.password_change",
  "auth.password_reset_request",
  "auth.password_reset",
  "user.create",
  "account_request.decline",
  "account_request.bulk_create",
  "account_request.bulk_decline",
  "user.delete",
  "user.restore",
  "user.resend_credentials",
  "user.role_change",
  "user.access_update",
  "access.grant",
  "access.revoke",
  "integration.authorize",
  "integration.exchange",
  "integration.validate",
  "payment_account.create",
  "payment_account.update",
  "payment_account.deactivate",
  "payment_account.reactivate",
  "payment_account.qr_replace",
  "payment_account.qr_remove",
  "user.access_cutoff_requested",
  "user.access_cutoff_withdrawn",
  "users.anonymize_run",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditEventInput = {
  action: AuditAction;
  outcome: AuditOutcome;
  /** Only set when the actor was authenticated; leave undefined for an unknown identity. */
  actorId?: string | null;
  targetUserId?: string | null;
  /** Set when a System, not a signed-in User, did it (HRMS cutting access). Wins over actorId. */
  systemActor?: { id: string; name: string };
  /** Short human-readable context. Never pass credentials; common secret shapes are redacted as a backstop. */
  detail?: string | null;
};

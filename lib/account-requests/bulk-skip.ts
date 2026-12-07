import type { ProvisionResult } from "@/lib/admin/user-provisioning";

/** The fixed list of reasons a request in a bulk create is skipped. */
export const SKIP_REASONS = [
  "Needs a last name",
  "Email already used",
  "Already created",
  "Already declined",
  "Cancelled by HR",
  "Could not send login email (account kept)",
  "Other",
] as const;
export type SkipReason = (typeof SKIP_REASONS)[number];

export type Skip = { reason: SkipReason; message?: string };

/** The reason an already-closed request cannot be created, or null while it is still New or Seen. */
export function closedReason(status: string): Skip | null {
  if (status === "created") return { reason: "Already created" };
  if (status === "declined") return { reason: "Already declined" };
  if (status === "cancelled") return { reason: "Cancelled by HR" };
  return null;
}

const LOGIN_NOT_CONFIRMED = /login delivery was not confirmed/i;
const NO_LONGER_OPEN = /no longer open/i;

/**
 * Why a failed single create becomes a skip. A failed login email keeps the account; a status change since the list
 * was read is named by `statusNow`; anything else is Other with the single flow's own message.
 */
export function skipFromFailure(failure: Extract<ProvisionResult, { ok: false }>, statusNow: string | null): Skip {
  if (LOGIN_NOT_CONFIRMED.test(failure.error)) return { reason: "Could not send login email (account kept)" };
  if (failure.fieldErrors?.email) return { reason: "Email already used" };
  if (NO_LONGER_OPEN.test(failure.error)) return (statusNow ? closedReason(statusNow) : null) ?? { reason: "Other", message: failure.error };
  const detail = failure.fieldErrors ? Object.values(failure.fieldErrors)[0] : undefined;
  return { reason: "Other", message: detail ?? failure.error };
}

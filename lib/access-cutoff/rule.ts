/** Why HRMS cuts a User's access. Mirrors the CHECK on "User"."cutOffReason". */
export const CUTOFF_REASONS = ["Resigned", "Terminated", "AWOL"] as const;
export type CutOffReason = (typeof CUTOFF_REASONS)[number];

/** A User is a Disabled User when the cut-off moment is set and not after now. */
export function isDisabled(cutOffAt: Date | null | undefined, now: Date): boolean {
  return cutOffAt != null && cutOffAt.getTime() <= now.getTime();
}

/** Deleted and Disabled Users are refused everywhere with the same answer, so nothing about the status leaks. */
export function isRefused(user: { isDeleted: boolean; cutOffAt?: Date | null }, now: Date): boolean {
  return user.isDeleted || isDisabled(user.cutOffAt, now);
}

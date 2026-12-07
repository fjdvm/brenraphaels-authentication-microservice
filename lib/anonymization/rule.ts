/** How long a User stays Deleted before the daily job anonymizes it (ticket #346). */
export const DEFAULT_ANONYMIZE_AFTER_DAYS = 365;
/** Most Users one run handles; the rest are picked up the next day. */
export const RUN_LIMIT = 500;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The configured period in whole days. An unset, non-numeric, zero or negative value falls back to the default. */
export function anonymizeAfterDays(value: string | undefined): number {
  const days = Number(value);
  return value && Number.isInteger(days) && days > 0 ? days : DEFAULT_ANONYMIZE_AFTER_DAYS;
}

/** A User Deleted at or before this moment is due. */
export function dueBefore(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

/** Values that stand in for the real ones. Built from the id alone, so they hold no personal data and stay unique per User. */
export function placeholderFor(userId: string) {
  return {
    firstName: "Deleted",
    lastName: "User",
    username: `deleted-${userId}`,
    email: `deleted-${userId}@anonymized.invalid`,
  };
}

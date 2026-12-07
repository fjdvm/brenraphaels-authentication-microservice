import { MANUAL_CUTOFF_REASONS, type ManualCutOffReason } from "@/lib/access-cutoff/rule";

export const REMARK_MAX_LENGTH = 300;

/** What the Deactivate dialog sends: `when` is "now" or a Manila wall-clock `YYYY-MM-DDTHH:mm` from a datetime-local field. */
export type DeactivationInput = { reason: unknown; remark: unknown; when: unknown };
export type Deactivation = { reason: ManualCutOffReason; remark: string; cutOffAt: Date | null };
export type DeactivationCheck = { ok: true; value: Deactivation } | { ok: false; error: string };

// Letters, digits, spaces and basic punctuation: a remark is a short note, not markup or a message with control characters.
const REMARK_CHARACTERS = /^[\p{L}\p{N} .,;:!?'’"()\-–/&%#+@]+$/u;
const MANILA_LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** The remark with whitespace (including line breaks) collapsed, so it reads as one line in the log. */
export function cleanRemark(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

/** Manila has no daylight saving: its wall clock is always UTC+8. */
export function parseManilaLocal(value: string): Date | null {
  const match = MANILA_LOCAL.exec(value.trim());
  if (!match) return null;

  const date = new Date(`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:00+08:00`);

  return Number.isNaN(date.getTime()) ? null : date;
}

/** Checks the reason, the required remark and the cut-off moment. A past moment is refused here, not treated as now. */
export function parseDeactivation({ reason, remark, when }: DeactivationInput, now: Date): DeactivationCheck {
  if (!MANUAL_CUTOFF_REASONS.includes(reason as ManualCutOffReason)) return { ok: false, error: "Choose Suspended or Other as the reason." };

  const cleaned = cleanRemark(remark);
  if (!cleaned) return { ok: false, error: "Enter a remark explaining why this account is being deactivated." };
  if (cleaned.length > REMARK_MAX_LENGTH) return { ok: false, error: `Use ${REMARK_MAX_LENGTH} characters or fewer for the remark.` };
  if (!REMARK_CHARACTERS.test(cleaned)) return { ok: false, error: "The remark can use letters, numbers and basic punctuation only." };

  if (when === "now") return { ok: true, value: { reason: reason as ManualCutOffReason, remark: cleaned, cutOffAt: null } };

  const moment = typeof when === "string" ? parseManilaLocal(when) : null;
  if (!moment) return { ok: false, error: "Enter the date and time to cut off access." };
  if (moment.getTime() <= now.getTime()) return { ok: false, error: "Choose a date and time in the future." };

  return { ok: true, value: { reason: reason as ManualCutOffReason, remark: cleaned, cutOffAt: moment } };
}

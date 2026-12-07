import { CUTOFF_REASONS, isDisabled, type CutOffReason } from "./rule";

/** What the Portal screens know about a User's cut-off. `at` is an ISO instant so it crosses to client components. */
export type CutOffView = { at: string; reason: CutOffReason };

export type CutOffDisplay = {
  /** Disabled now, or scheduled for later. */
  state: "disabled" | "scheduled";
  reason: CutOffReason;
  /** "Access ends 31 Dec 2026, 11:59 PM", shown while the cut-off is still ahead. */
  accessEnds: string | null;
};

/** The stored moment and reason as the screens carry them; the reason is checked in the database, so an unknown one means no cut-off. */
export function toCutOffView(cutOffAt: Date | null, reason: string | null): CutOffView | null {
  if (!cutOffAt || !CUTOFF_REASONS.includes(reason as CutOffReason)) return null;

  return { at: cutOffAt.toISOString(), reason: reason as CutOffReason };
}

/** Manila time, the zone HR works in, whatever the Administrator's browser says. */
export function formatCutOffMoment(moment: Date): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Manila",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(moment);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value ?? "";

  return `${part("day")} ${part("month")} ${part("year")}, ${part("hour")}:${part("minute")} ${part("dayPeriod")}`;
}

/** The badge and line for a row or the detail, or null when the User has no cut-off. */
export function describeCutOff(cutOff: CutOffView | null | undefined, now: Date): CutOffDisplay | null {
  if (!cutOff) return null;

  const moment = new Date(cutOff.at);
  const disabled = isDisabled(moment, now);

  return {
    state: disabled ? "disabled" : "scheduled",
    reason: cutOff.reason,
    accessEnds: disabled ? null : `Access ends ${formatCutOffMoment(moment)}`,
  };
}

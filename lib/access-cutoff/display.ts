import { CUTOFF_REASONS, isDisabled, type CutOffReason } from "./rule";

/** What the Portal screens know about a User's cut-off. `at` is an ISO instant so it crosses to client components. */
export type CutOffView = {
  at: string;
  reason: CutOffReason;
  /** Who recorded it (HRMS's requester or the Administrator) and when, for the Reactivate dialog. */
  by?: string | null;
  setAt?: string | null;
  /** An Administrator's remark, from a manual Deactivate only. */
  remark?: string | null;
};

type StoredCutOff = { cutOffAt: Date | null; cutOffReason: string | null; cutOffRequestedBy: string | null; cutOffSetAt: Date | null; cutOffRemark: string | null };

export type CutOffDisplay = {
  /** Disabled now, or scheduled for later. */
  state: "disabled" | "scheduled";
  reason: CutOffReason;
  /** "Access ends 31 Dec 2026, 11:59 PM", shown while the cut-off is still ahead. */
  accessEnds: string | null;
};

/** The stored moment and reason as the screens carry them; the reason is checked in the database, so an unknown one means no cut-off. */
export function toCutOffView(stored: StoredCutOff): CutOffView | null {
  if (!stored.cutOffAt || !CUTOFF_REASONS.includes(stored.cutOffReason as CutOffReason)) return null;

  return {
    at: stored.cutOffAt.toISOString(),
    reason: stored.cutOffReason as CutOffReason,
    by: stored.cutOffRequestedBy,
    setAt: stored.cutOffSetAt?.toISOString() ?? null,
    remark: stored.cutOffRemark,
  };
}

/** "Dec 5, 2026" in Manila time, for "Deactivated by <name> on <day>". */
export function formatCutOffDay(moment: Date): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", day: "numeric", month: "short", year: "numeric" }).format(moment);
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

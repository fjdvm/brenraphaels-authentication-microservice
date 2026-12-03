import type { AuditLogEntry } from "@/lib/audit/audit-logs";

export type LogSort = "newest" | "oldest" | "action-asc" | "user-asc";

/** Filters applied in the browser to the events already loaded; blank means no filter. */
export type LocalLogFilter = { outcome?: "" | AuditLogEntry["outcome"]; system?: string };

export const LOG_SORTS: { value: LogSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "action-asc", label: "Action A–Z" },
  { value: "user-asc", label: "User A–Z" },
];

const time = (entry: AuditLogEntry) => entry.occurredAt.getTime();

const COMPARE: Record<LogSort, (a: AuditLogEntry, b: AuditLogEntry) => number> = {
  newest: (a, b) => time(b) - time(a),
  oldest: (a, b) => time(a) - time(b),
  "action-asc": (a, b) => a.action.localeCompare(b.action) || time(b) - time(a),
  "user-asc": (a, b) => a.actor.localeCompare(b.actor) || time(b) - time(a),
};

/** The loaded events narrowed by outcome and System, then sorted. Frontend only; the input is left untouched. */
export function viewEntries(entries: AuditLogEntry[], filter: LocalLogFilter, sort: LogSort): AuditLogEntry[] {
  return entries
    .filter((entry) => (!filter.outcome || entry.outcome === filter.outcome) && (!filter.system || entry.system === filter.system))
    .sort(COMPARE[sort]);
}

/** The Systems present in the loaded events, for a dropdown. */
export function entrySystems(entries: AuditLogEntry[]): string[] {
  return [...new Set(entries.map((entry) => entry.system))].sort((a, b) => a.localeCompare(b));
}

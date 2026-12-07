import type { AuditEventInput } from "@/lib/audit/events";
import { dueBefore } from "./rule";
import type { AnonymizeStore } from "./store";

export type AnonymizePorts = {
  store: AnonymizeStore;
  audit(event: AuditEventInput): Promise<void>;
  now(): Date;
  /** Days a User stays Deleted before it is anonymized. */
  days: number;
};

export type AnonymizeResult = { due: number; anonymized: number; failed: number };

/**
 * Anonymizes every User Deleted for the configured period. A failure on one User is counted and the rest
 * go on; a repeat run finds nothing left to do. Records one summary Audit Event with counts only.
 */
export async function anonymizeDeletedUsers({ store, audit, now, days }: AnonymizePorts): Promise<AnonymizeResult> {
  const started = now();
  const cutoff = dueBefore(started, days);
  const ids = await store.findDueIds(cutoff);
  const result: AnonymizeResult = { due: ids.length, anonymized: 0, failed: 0 };

  for (const id of ids) {
    try {
      if (await store.anonymize(id, cutoff, started)) result.anonymized += 1;
    } catch {
      result.failed += 1;
    }
  }

  await audit({
    action: "users.anonymize_run",
    outcome: result.failed > 0 ? "FAILURE" : "SUCCESS",
    systemActor: { id: "anonymize-deleted-users", name: "Anonymize deleted Users" },
    detail: `Anonymized ${result.anonymized} of ${result.due} due User(s); ${result.failed} failed.`,
  });
  return result;
}

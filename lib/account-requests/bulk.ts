import type { ProvisionResult } from "@/lib/admin/user-provisioning";
import { closedReason, skipFromFailure, type Skip } from "./bulk-skip";

/** Most requests one bulk action takes, so a click never runs for minutes. */
export const BULK_LIMIT = 25;
export const BULK_LIMIT_MESSAGE = `Select up to ${BULK_LIMIT} at a time`;

export type BulkRequest = { id: string; reference: string; personName: string; workEmail: string; roleId: string; moduleIds: string[]; status: string; createdAt: Date };
export type BulkOutcome = { id: string; reference: string; personName: string } & (
  | { outcome: "created"; username: string }
  | ({ outcome: "skipped" } & Skip)
);
export type BulkCreateResult = { ok: true; rows: BulkOutcome[] } | { ok: false; error: string };

export type BulkCreatePorts = {
  /** Every request with one of these ids; ids that do not exist are left out. */
  findRequests(ids: string[]): Promise<BulkRequest[]>;
  /** The same operation as the single Create account form, one transaction for this request alone. */
  createOne(id: string, input: { firstName: string; lastName: string; email: string; roleId: string; moduleIds: string[] }): Promise<ProvisionResult>;
  audit(detail: string): Promise<void>;
};

/** "Maria Luisa Santos" is first name "Maria Luisa", last name "Santos", as the form fills them. A single word has no last name. */
export function splitName(personName: string): { firstName: string; lastName: string } | null {
  const names = personName.trim().split(/\s+/).filter(Boolean);
  return names.length < 2 ? null : { firstName: names.slice(0, -1).join(" "), lastName: names.at(-1)! };
}

/**
 * Creates each selected request's account, oldest request first so Usernames follow request order. Every request is its own
 * operation: a skip or a failure never stops the next one. The requested Role and Modules are used as they are.
 */
export async function bulkCreateRequests(ids: string[], ports: BulkCreatePorts): Promise<BulkCreateResult> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return { ok: false, error: "Select at least one request." };
  if (unique.length > BULK_LIMIT) return { ok: false, error: BULK_LIMIT_MESSAGE };
  const found = await ports.findRequests(unique);
  const byId = new Map(found.map((request) => [request.id, request]));
  const ordered = [...found].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const rows: BulkOutcome[] = [];
  for (const request of ordered) rows.push(await createOne(request, ports));
  for (const id of unique) if (!byId.has(id)) rows.push({ id, reference: "", personName: "Unknown request", outcome: "skipped", reason: "Other", message: "This request no longer exists." });
  const created = rows.filter((row) => row.outcome === "created").length;
  // The log entry never costs the Administrator their results.
  await ports.audit(`Bulk create of ${unique.length} Account requests: ${created} created, ${rows.length - created} skipped.`).catch((error) => console.error("Could not log a bulk create", error));
  return { ok: true, rows };
}

async function createOne(request: BulkRequest, ports: BulkCreatePorts): Promise<BulkOutcome> {
  const who = { id: request.id, reference: request.reference, personName: request.personName };
  const skip = (reason: Skip): BulkOutcome => ({ ...who, outcome: "skipped", ...reason });
  const closed = closedReason(request.status);
  if (closed) return skip(closed);
  const names = splitName(request.personName);
  if (!names) return skip({ reason: "Needs a last name" });
  try {
    const result = await ports.createOne(request.id, { ...names, email: request.workEmail, roleId: request.roleId, moduleIds: request.moduleIds });
    if (result.ok) return { ...who, outcome: "created", username: result.user.username };
    const now = result.error.match(/no longer open/i) ? (await ports.findRequests([request.id]))[0]?.status ?? null : null;
    return skip(skipFromFailure(result, now));
  } catch (error) {
    console.error("Bulk create of an Account request failed", error);
    return skip({ reason: "Other", message: "This request could not be created. Open it to try again." });
  }
}

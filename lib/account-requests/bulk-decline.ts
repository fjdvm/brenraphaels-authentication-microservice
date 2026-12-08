import { BULK_LIMIT, BULK_LIMIT_MESSAGE, type BulkRequest } from "./bulk";
import { closedReason, type Skip } from "./bulk-skip";
import { declineInput } from "./decline";

export type DeclineRow = { id: string; reference: string; personName: string } & ({ outcome: "declined" } | ({ outcome: "skipped" } & Skip));
export type BulkDeclineResult = { ok: true; rows: DeclineRow[] } | { ok: false; error: string };

export type BulkDeclinePorts = {
  /** Every request with one of these ids; ids that do not exist are left out. */
  findRequests(ids: string[]): Promise<Pick<BulkRequest, "id" | "reference" | "personName" | "status" | "createdAt">[]>;
  /** The same operation as the single Decline dialog, one transaction for this request alone. */
  declineOne(id: string, input: { reason: string; message?: string }): Promise<{ ok: true } | { ok: false; error: string }>;
  audit(detail: string): Promise<void>;
};

/**
 * Declines each selected request with the one reason and message, oldest first. Every request is its own operation: one that was
 * created or cancelled meanwhile is skipped with its reason and never declined, and a failure never stops the next one.
 */
export async function bulkDeclineRequests(ids: string[], input: unknown, ports: BulkDeclinePorts): Promise<BulkDeclineResult> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return { ok: false, error: "Select at least one request." };
  if (unique.length > BULK_LIMIT) return { ok: false, error: BULK_LIMIT_MESSAGE };
  const parsed = declineInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Enter a reason (up to 250 characters) and an optional message (up to 5000 characters)." };
  const found = await ports.findRequests(unique);
  const ordered = [...found].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const rows: DeclineRow[] = [];
  for (const request of ordered) rows.push(await declineOne(request, parsed.data, ports));
  const known = new Set(found.map((request) => request.id));
  for (const id of unique) if (!known.has(id)) rows.push({ id, reference: "", personName: "Unknown request", outcome: "skipped", reason: "Other", message: "This request no longer exists." });
  const declined = rows.filter((row) => row.outcome === "declined").length;
  // The log entry never costs the Administrator their results.
  await ports.audit(`Bulk decline of ${unique.length} Account requests: ${declined} declined, ${rows.length - declined} skipped.`).catch((error) => console.error("Could not log a bulk decline", error));
  return { ok: true, rows };
}

async function declineOne(request: Pick<BulkRequest, "id" | "reference" | "personName" | "status">, input: { reason: string; message?: string }, ports: BulkDeclinePorts): Promise<DeclineRow> {
  const who = { id: request.id, reference: request.reference, personName: request.personName };
  const skip = (reason: Skip): DeclineRow => ({ ...who, outcome: "skipped", ...reason });
  const closed = closedReason(request.status);
  if (closed) return skip(closed);
  try {
    const result = await ports.declineOne(request.id, input);
    if (result.ok) return { ...who, outcome: "declined" };
    // Created or cancelled since the list was read: name what it is now.
    const now = (await ports.findRequests([request.id]))[0]?.status;
    return skip((now ? closedReason(now) : null) ?? { reason: "Other", message: result.error });
  } catch (error) {
    console.error("Bulk decline of an Account request failed", error);
    return skip({ reason: "Other", message: "This request could not be declined. Open it to try again." });
  }
}

import { RETENTION_PRESETS, type RetentionClient, type RetentionPreset, type RetentionRequester } from "./log-retention";

export type DeletionPreview = { status: "ok"; before: string; eventCount: number } | { status: "error"; message: string };
export type DeletionOutcome = { status: "deleted"; deletedCount: number } | { status: "error"; message: string };

const UNAVAILABLE = "System logs couldn't be reached. Try again.";

export const isPreset = (value: unknown): value is RetentionPreset =>
  RETENTION_PRESETS.includes(Number(value) as RetentionPreset);

/** Resolves "older than N months" to the exact cut-off and how many events it would delete. */
export async function previewDeletion(client: Pick<RetentionClient, "preview">, months: unknown): Promise<DeletionPreview> {
  if (!isPreset(months)) return { status: "error", message: "Choose 1, 3 or 6 months." };
  try {
    return { status: "ok", ...(await client.preview(Number(months) as RetentionPreset)) };
  } catch (error) {
    console.error("Failed to preview a System Logs deletion", error);
    return { status: "error", message: UNAVAILABLE };
  }
}

/**
 * Deletes System Logs older than `before`, only what the downloaded archive holds. The audit-logs service refuses
 * without a completed archive covering the range, so a skipped or broken download can never delete anything.
 */
export async function deleteOlderLogs(
  client: Pick<RetentionClient, "purge">,
  requestedBy: RetentionRequester,
  input: { before?: unknown; archiveId?: unknown; months?: unknown },
): Promise<DeletionOutcome> {
  const before = typeof input.before === "string" && !Number.isNaN(Date.parse(input.before)) ? input.before : null;
  const archiveId = typeof input.archiveId === "string" && /^[0-9a-f-]{36}$/i.test(input.archiveId) ? input.archiveId : null;
  if (!before || !archiveId) return { status: "error", message: "Download the logs first, then delete them." };

  try {
    const result = await client.purge({ before, archiveId, olderThanMonths: isPreset(input.months) ? (Number(input.months) as RetentionPreset) : null, requestedBy });
    if (result.status === "deleted") return result;
    return {
      status: "error",
      message: result.status === "archive_required" ? "That download doesn't cover these logs. Download them again, then delete." : "Deleting System Logs isn't available right now.",
    };
  } catch (error) {
    console.error("Failed to delete System Logs", error);
    return { status: "error", message: UNAVAILABLE };
  }
}

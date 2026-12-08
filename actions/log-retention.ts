"use server";

import { revalidatePath } from "next/cache";

import { retentionClient } from "@/lib/audit/log-retention.server";
import { deleteOlderLogs, previewDeletion, type DeletionOutcome, type DeletionPreview } from "@/lib/audit/log-retention-delete";
import { requireFullAccess } from "@/lib/auth/session";

/** How many events "older than N months" would delete. Only Admins delete, so only Admins preview. */
export async function previewLogDeletionAction(months: unknown): Promise<DeletionPreview> {
  await requireFullAccess();
  return previewDeletion(retentionClient, months);
}

/** Deletes after the Admin downloaded the archive in the same dialog. A CEO or VP is refused before anything runs. */
export async function deleteLogsAction(input: { before?: unknown; archiveId?: unknown; months?: unknown }): Promise<DeletionOutcome> {
  const administrator = await requireFullAccess();
  try {
    return await deleteOlderLogs(retentionClient, { id: administrator.id, name: `${administrator.firstName} ${administrator.lastName}` }, input);
  } finally {
    revalidatePath("/settings/log-retention");
    revalidatePath("/admin/system-logs");
  }
}

import { trackedFetch } from "@/lib/loading-bar/store";

import { save } from "./system-logs-download";

export type ArchiveDownload = { status: "ok"; archiveId: string } | { status: "error" };

export const ARCHIVE_PATH = "/api/log-retention/archive";

/**
 * Downloads every System Logs event before `before` as JSON and saves it. Read in full before saving, so only a
 * complete file is saved, and its archive id is what a deletion then needs.
 */
export async function downloadRetentionArchive(before: string): Promise<ArchiveDownload> {
  try {
    const response = await trackedFetch(`${ARCHIVE_PATH}?${new URLSearchParams({ before })}`, { cache: "no-store" });
    const archiveId = response.headers.get("x-archive-id");
    if (!response.ok || !archiveId) return { status: "error" };

    const name = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? "system-logs.json";
    save(await response.blob(), name);
    return { status: "ok", archiveId };
  } catch {
    return { status: "error" };
  }
}

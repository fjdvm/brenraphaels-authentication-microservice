import { describe, expect, it, vi } from "vitest";

import { deleteOlderLogs, previewDeletion } from "./log-retention-delete";

const admin = { id: "u1", name: "Ada Admin" };
const archiveId = "11111111-1111-1111-1111-111111111111";

describe("deleting System Logs by hand", () => {
  it("previews only 1, 3 or 6 months", async () => {
    const preview = vi.fn(async () => ({ before: "2026-09-07T16:00:00.000Z", eventCount: 4 }));
    expect(await previewDeletion({ preview }, 3)).toEqual({ status: "ok", before: "2026-09-07T16:00:00.000Z", eventCount: 4 });
    expect(await previewDeletion({ preview }, 2)).toMatchObject({ status: "error" });
    expect(preview).toHaveBeenCalledTimes(1);
  });

  it("asks for the download before deleting anything", async () => {
    const purge = vi.fn();
    expect(await deleteOlderLogs({ purge }, admin, { before: "2026-09-07T16:00:00.000Z" })).toEqual({ status: "error", message: "Download the logs first, then delete them." });
    expect(await deleteOlderLogs({ purge }, admin, { before: "nope", archiveId })).toMatchObject({ status: "error" });
    expect(purge).not.toHaveBeenCalled();
  });

  it("deletes with the archive and says why the service refused", async () => {
    const purge = vi.fn().mockResolvedValueOnce({ status: "deleted", deletedCount: 9 }).mockResolvedValueOnce({ status: "archive_required" });
    const input = { before: "2026-09-07T16:00:00.000Z", archiveId, months: 3 };

    expect(await deleteOlderLogs({ purge }, admin, input)).toEqual({ status: "deleted", deletedCount: 9 });
    expect(purge).toHaveBeenCalledWith({ before: input.before, archiveId, olderThanMonths: 3, requestedBy: admin });
    expect(await deleteOlderLogs({ purge }, admin, input)).toEqual({ status: "error", message: "That download doesn't cover these logs. Download them again, then delete." });
  });
});

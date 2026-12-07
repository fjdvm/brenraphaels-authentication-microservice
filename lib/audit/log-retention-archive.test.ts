import { describe, expect, it, vi } from "vitest";

import { handleRetentionArchive } from "./log-retention-archive";

const viewer = (roleName: string, mustChangePassword = false) => async () => ({ id: "u1", firstName: "Vera", lastName: "Vp", roleName, mustChangePassword });
const url = (before: string) => new URL(`https://portal.example/api/log-retention/archive?before=${encodeURIComponent(before)}`);
const stream = () => new Response('{"events":[]}').body!;

describe("the Audit log retention download", () => {
  it("streams JSON for Admin, CEO and VP, named by the last day, with the archive id", async () => {
    for (const role of ["Admin", "CEO", "VP", "Vice President"]) {
      const archive = vi.fn(async () => ({ archiveId: "arch-1", body: stream() }));
      const response = await handleRetentionArchive({ resolveViewer: viewer(role), archive }, url("2026-09-30T16:00:00.000Z"));

      expect(response.status).toBe(200);
      expect(response.headers.get("x-archive-id")).toBe("arch-1");
      expect(response.headers.get("content-disposition")).toBe('attachment; filename="system-logs_beginning_2026-09-30.json"');
      expect(archive).toHaveBeenCalledWith("2026-09-30T16:00:00.000Z", { id: "u1", name: "Vera Vp" });
    }
  });

  it("refuses everyone else, anyone signed out, and a range that hasn't ended", async () => {
    const archive = vi.fn();
    expect((await handleRetentionArchive({ resolveViewer: async () => null, archive }, url("2026-01-01T00:00:00Z"))).status).toBe(401);
    expect((await handleRetentionArchive({ resolveViewer: viewer("General Manager"), archive }, url("2026-01-01T00:00:00Z"))).status).toBe(403);
    expect((await handleRetentionArchive({ resolveViewer: viewer("Admin", true), archive }, url("2026-01-01T00:00:00Z"))).status).toBe(403);
    expect((await handleRetentionArchive({ resolveViewer: viewer("Admin"), archive }, url("2999-01-01T00:00:00Z"))).status).toBe(400);
    expect((await handleRetentionArchive({ resolveViewer: viewer("Admin"), archive }, url("soon"))).status).toBe(400);
    expect(archive).not.toHaveBeenCalled();
  });

  it("says so when the service can't start the download", async () => {
    const response = await handleRetentionArchive({ resolveViewer: viewer("Admin"), archive: async () => { throw new Error("down"); } }, url("2026-01-01T00:00:00Z"));
    expect(response.status).toBe(502);
  });
});

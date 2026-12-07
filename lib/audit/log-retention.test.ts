import { describe, expect, it } from "vitest";

import { archiveFileName, createRetentionClient, lastCoveredDay } from "./log-retention";

type Call = { url: string; init: RequestInit };

function client(respond: (url: string) => Response, manageKey = "manage-key") {
  const calls: Call[] = [];
  const fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond(url);
  }) as unknown as typeof globalThis.fetch;
  return { calls, retention: createRetentionClient({ baseUrl: "https://gateway.example/audit/", readKey: "read-key", manageKey, fetch }) };
}
const auth = (call: Call) => (call.init.headers as Record<string, string>).Authorization;

describe("the retention client", () => {
  it("reads the schedule with the read key, status and history included", async () => {
    const { calls, retention } = client(() =>
      Response.json({
        cycle: { label: "2026-Q4", end: "2026-12-31T16:00:00.000Z", deletion_at: "2027-01-07T16:00:00.000Z", event_count: 12, deleted_at: null, status: "waiting_for_download", downloadable: true, archived: false },
        latest_archive: null,
        history: [{ occurred_at: "2027-01-08T00:00:00.000Z", action: "audit_log.deletion_notice_sent", outcome: "success", actor_display_name: "Audit log retention", description: "Reminded." }],
      }),
    );

    const schedule = await retention.schedule();

    expect(calls[0].url).toBe("https://gateway.example/audit/retention");
    expect(auth(calls[0])).toBe("Bearer read-key");
    expect(schedule.cycle).toMatchObject({ label: "2026-Q4", eventCount: 12, status: "waiting_for_download", downloadable: true, archived: false });
    expect(schedule.history).toEqual([{ occurredAt: "2027-01-08T00:00:00.000Z", action: "audit_log.deletion_notice_sent", outcome: "success", actor: "Audit log retention", description: "Reminded." }]);
  });

  it("previews a preset and streams an archive with its id", async () => {
    const { calls, retention } = client((url) =>
      url.includes("/preview")
        ? Response.json({ before: "2026-09-07T16:00:00.000Z", older_than_months: 3, event_count: 40 })
        : new Response('{"events":[]}', { headers: { "x-archive-id": "11111111-1111-1111-1111-111111111111" } }),
    );

    expect(await retention.preview(3)).toEqual({ before: "2026-09-07T16:00:00.000Z", eventCount: 40 });
    expect(calls[0].url).toContain("older_than_months=3");

    const archive = await retention.archive("2026-09-07T16:00:00.000Z", { id: "u1", name: "Ada Admin" });
    expect(archive.archiveId).toBe("11111111-1111-1111-1111-111111111111");
    expect(new URL(calls[1].url).searchParams.get("requested_by_name")).toBe("Ada Admin");
    expect(auth(calls[1])).toBe("Bearer read-key");
  });

  it("deletes with the retention key, and reports a refused or unconfigured deletion", async () => {
    const statuses = [200, 409, 503];
    const { calls, retention } = client(() => {
      const status = statuses.shift()!;
      return status === 200 ? Response.json({ deleted_count: 7 }) : Response.json({ error: "no" }, { status });
    });
    const request = { before: "2026-09-07T16:00:00.000Z", archiveId: "a", olderThanMonths: 3 as const, requestedBy: { id: "u1", name: "Ada Admin" } };

    expect(await retention.purge(request)).toEqual({ status: "deleted", deletedCount: 7 });
    expect(auth(calls[0])).toBe("Bearer manage-key");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ before: request.before, archive_id: "a", older_than_months: 3, requested_by_id: "u1", requested_by_name: "Ada Admin" });
    expect(await retention.purge(request)).toEqual({ status: "archive_required" });
    expect(await retention.purge(request)).toEqual({ status: "unavailable" });
  });

  it("never deletes without its retention key", async () => {
    const { calls, retention } = client(() => Response.json({}), "");
    expect(await retention.purge({ before: "x", archiveId: "a", olderThanMonths: null, requestedBy: { id: "u", name: "U" } })).toEqual({ status: "unavailable" });
    expect(calls).toHaveLength(0);
  });
});

describe("archive naming", () => {
  it("names the last Philippine day the download covers", () => {
    expect(lastCoveredDay("2026-12-31T16:00:00.000Z")).toBe("2026-12-31");
    expect(archiveFileName("2026-12-31T16:00:00.000Z")).toBe("system-logs_beginning_2026-12-31.json");
  });
});

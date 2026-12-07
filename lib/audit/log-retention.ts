/**
 * The audit-logs service's retention routes (its ADR-0006 and ADR-0007), as the Log retention page uses them.
 * Reads and the JSON download use the Portal's read key; deleting needs the separate manage:retention key, so a
 * leaked read key can never delete anything.
 */

export const RETENTION_PRESETS = [1, 3, 6] as const;
export type RetentionPreset = (typeof RETENTION_PRESETS)[number];

/** scheduled: deletion date ahead. waiting_for_download: past it, nobody has downloaded. due: downloaded, deleted on the next daily run. */
export type RetentionStatus = "scheduled" | "waiting_for_download" | "due";

export type RetentionHistoryEntry = {
  occurredAt: string;
  action: "audit_log.purged" | "audit_log.deletion_notice_sent" | "audit_log.exported";
  outcome: "success" | "failure";
  actor: string;
  description: string;
};

export type RetentionSchedule = {
  cycle: {
    label: string;
    /** The instant the cycle ends: everything before it goes in this deletion. */
    end: string;
    deletionAt: string;
    eventCount: number;
    status: RetentionStatus;
    /** The cycle has ended, so it can be downloaded. */
    downloadable: boolean;
    /** Someone has downloaded a copy covering it. */
    archived: boolean;
    deletedAt: string | null;
  };
  latestArchive: { before: string; eventCount: number; requestedBy: string; completedAt: string } | null;
  history: RetentionHistoryEntry[];
};

export type RetentionRequester = { id: string; name: string };

export type RetentionDeletion =
  | { status: "deleted"; deletedCount: number }
  /** The service refused: the archive is missing or does not cover the range. */
  | { status: "archive_required" }
  | { status: "unavailable" };

export type RetentionClient = {
  schedule(): Promise<RetentionSchedule>;
  preview(olderThanMonths: RetentionPreset): Promise<{ before: string; eventCount: number }>;
  /** Streams the JSON Archive; the service records it only once the last byte is sent. */
  archive(before: string, requestedBy: RetentionRequester): Promise<{ archiveId: string; body: ReadableStream<Uint8Array> }>;
  purge(request: { before: string; archiveId: string; olderThanMonths: RetentionPreset | null; requestedBy: RetentionRequester }): Promise<RetentionDeletion>;
};

type Config = { baseUrl: string; readKey: string; manageKey: string; fetch?: typeof fetch; timeoutMs?: number };

export function retentionGatewayConfig(env: {
  API_GATEWAY_URL?: string;
  API_GATEWAY_AUDIT_READ_KEY?: string;
  API_GATEWAY_AUDIT_RETENTION_KEY?: string;
}): Config {
  const gateway = env.API_GATEWAY_URL?.replace(/\/+$/, "");
  return {
    baseUrl: gateway ? `${gateway}/audit` : "",
    readKey: env.API_GATEWAY_AUDIT_READ_KEY ?? "",
    manageKey: env.API_GATEWAY_AUDIT_RETENTION_KEY ?? "",
  };
}

type ServiceSchedule = {
  cycle: {
    label: string; end: string; deletion_at: string; event_count: number; deleted_at: string | null;
    status?: RetentionStatus; downloadable?: boolean; archived?: boolean;
  };
  latest_archive: { before: string; event_count: number; requested_by_name: string; completed_at: string } | null;
  history?: { occurred_at: string; action: RetentionHistoryEntry["action"]; outcome: RetentionHistoryEntry["outcome"]; actor_display_name: string; description: string }[];
};

export function createRetentionClient(config: Config): RetentionClient {
  const base = config.baseUrl.replace(/\/+$/, "");
  const doFetch = config.fetch ?? fetch;
  const timeoutMs = config.timeoutMs ?? 15_000;

  const send = (path: string, key: string, init: RequestInit = {}, timed = true) =>
    doFetch(`${base}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${key}`, ...(init.body ? { "Content-Type": "application/json" } : {}) },
      cache: "no-store",
      ...(timed ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    });

  const readJson = async <T>(response: Response): Promise<T> => {
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Audit-logs service answered ${response.status}`);
    }
    return (await response.json()) as T;
  };

  return {
    async schedule() {
      const body = await readJson<ServiceSchedule>(await send("/retention", config.readKey));
      const { cycle } = body;
      return {
        cycle: {
          label: cycle.label,
          end: cycle.end,
          deletionAt: cycle.deletion_at,
          eventCount: cycle.event_count,
          status: cycle.status ?? "scheduled",
          downloadable: cycle.downloadable ?? Date.parse(cycle.end) <= Date.now(),
          archived: cycle.archived ?? false,
          deletedAt: cycle.deleted_at,
        },
        latestArchive: body.latest_archive && {
          before: body.latest_archive.before,
          eventCount: body.latest_archive.event_count,
          requestedBy: body.latest_archive.requested_by_name,
          completedAt: body.latest_archive.completed_at,
        },
        history: (body.history ?? []).map((entry) => ({
          occurredAt: entry.occurred_at,
          action: entry.action,
          outcome: entry.outcome,
          actor: entry.actor_display_name,
          description: entry.description,
        })),
      };
    },

    async preview(olderThanMonths) {
      const body = await readJson<{ before: string; event_count: number }>(
        await send(`/retention/preview?${new URLSearchParams({ older_than_months: String(olderThanMonths) })}`, config.readKey),
      );
      return { before: body.before, eventCount: body.event_count };
    },

    async archive(before, requestedBy) {
      const params = new URLSearchParams({ before, requested_by_id: requestedBy.id, requested_by_name: requestedBy.name });
      // A large archive streams for minutes, so only a failed start is reported here.
      const response = await send(`/retention/archive?${params}`, config.readKey, { method: "GET" }, false);
      const archiveId = response.headers.get("x-archive-id");
      if (!response.ok || !response.body || !archiveId) {
        await response.body?.cancel();
        throw new Error(`Audit-logs service answered ${response.status}`);
      }
      return { archiveId, body: response.body };
    },

    async purge({ before, archiveId, olderThanMonths, requestedBy }) {
      if (!config.manageKey) return { status: "unavailable" };
      const response = await send("/retention/purge", config.manageKey, {
        method: "POST",
        body: JSON.stringify({
          before,
          archive_id: archiveId,
          ...(olderThanMonths ? { older_than_months: olderThanMonths } : {}),
          requested_by_id: requestedBy.id,
          requested_by_name: requestedBy.name,
        }),
      }, false);
      if (response.status === 409) {
        await response.body?.cancel();
        return { status: "archive_required" };
      }
      if (response.status === 503) {
        await response.body?.cancel();
        return { status: "unavailable" };
      }
      const body = await readJson<{ deleted_count: number }>(response);
      return { status: "deleted", deletedCount: body.deleted_count };
    },
  };
}

const PHT_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" });

/** The last Philippine day a deletion with this `before` covers, as YYYY-MM-DD: `before` is that day's following midnight. */
export function lastCoveredDay(before: string): string {
  return PHT_DAY.format(new Date(Date.parse(before) - 1));
}

/** The downloaded file's name: every event from the beginning up to the last covered day. */
export function archiveFileName(before: string): string {
  return `system-logs_beginning_${lastCoveredDay(before)}.json`;
}

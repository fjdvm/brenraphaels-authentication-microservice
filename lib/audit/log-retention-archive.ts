import { canOpenLogRetention } from "@/lib/auth/role-authority";

import { archiveFileName, type RetentionClient } from "./log-retention";

type Viewer = { id: string; firstName: string; lastName: string; roleName: string; mustChangePassword: boolean };

type Deps = {
  /** The signed-in User, resolved from the session. Never taken from the request. */
  resolveViewer: () => Promise<Viewer | null>;
  archive: RetentionClient["archive"];
};

const NO_STORE = { "Cache-Control": "no-store" };
const json = (error: string, status: number) => Response.json({ error }, { status, headers: NO_STORE });

/**
 * The Audit log retention download: every System Logs event before `before`, streamed as JSON from the audit-logs
 * service through the Portal's server, so its key never reaches the browser. The service counts the download as an
 * Archive only once the last byte is sent; its id comes back in X-Archive-Id for a deletion that needs it.
 */
export async function handleRetentionArchive(deps: Deps, url: URL): Promise<Response> {
  const viewer = await deps.resolveViewer();
  if (!viewer) return json("Unauthorized", 401);
  if (!canOpenLogRetention(viewer.roleName) || viewer.mustChangePassword) return json("Admin, CEO and VP only", 403);

  const before = url.searchParams.get("before") ?? "";
  const moment = Date.parse(before);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(before) || Number.isNaN(moment) || moment > Date.now()) {
    return json("Choose a range that has already ended", 400);
  }

  let archive: Awaited<ReturnType<RetentionClient["archive"]>>;
  try {
    archive = await deps.archive(new Date(moment).toISOString(), { id: viewer.id, name: `${viewer.firstName} ${viewer.lastName}` });
  } catch (error) {
    console.error("Failed to download System Logs for retention", error);
    return json("System logs couldn't be downloaded right now", 502);
  }

  return new Response(archive.body, {
    headers: {
      ...NO_STORE,
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${archiveFileName(before)}"`,
      "X-Archive-Id": archive.archiveId,
    },
  });
}

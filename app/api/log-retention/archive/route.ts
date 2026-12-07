import { handleRetentionArchive } from "@/lib/audit/log-retention-archive";
import { retentionClient } from "@/lib/audit/log-retention.server";
import { getPortalUser } from "@/lib/auth/session";

export function GET(request: Request): Promise<Response> {
  return handleRetentionArchive({ resolveViewer: getPortalUser, archive: retentionClient.archive }, new URL(request.url));
}

import { timingSafeEqual } from "node:crypto";
import { runAnonymization } from "@/lib/anonymization/live.server";
import { deleteExpiredAttemptCounters } from "@/lib/auth/attempt-limit.server";


function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called by the daily GitHub Actions schedule with the shared CRON_SECRET. Anonymizes Users Deleted for the retention period (ticket #346), then deletes expired attempt-limit counters. */
export async function GET(request: Request) {
  if (!authorized(request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  try {
    const result = await runAnonymization();
    // Expired attempt-limit counters ride along with the daily job (ticket #372); a failed cleanup never turns it red.
    const attemptCountersDeleted = await deleteExpiredAttemptCounters().catch(() => undefined);
    return Response.json({ ...result, attemptCountersDeleted }, { status: result.failed > 0 ? 500 : 200, headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

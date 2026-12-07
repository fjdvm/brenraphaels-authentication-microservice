import { timingSafeEqual } from "node:crypto";
import { runAnonymization } from "@/lib/anonymization/live.server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const given = Buffer.from(header);
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called by the daily GitHub Actions schedule with the shared CRON_SECRET. Anonymizes Users Deleted for the retention period (ticket #346). */
export async function GET(request: Request) {
  if (!authorized(request.headers.get("authorization"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401, headers: { "cache-control": "no-store" } });
  }
  try {
    const result = await runAnonymization();
    return Response.json(result, { status: result.failed > 0 ? 500 : 200, headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ error: "Unavailable" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

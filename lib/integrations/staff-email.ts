import { isRefused } from "@/lib/access-cutoff/rule";
import { parseBasicCredentials } from "./basic";
import { hashToken, safeEqual } from "./tokens";

type Ports = {
  findSystemByName(name: string): Promise<{ id: string; backendSecretHash: string | null } | null>;
  /** The Portal user with this email (already lower case), Deleted or not, or null. */
  findUserByEmail(email: string): Promise<{ isDeleted: boolean; cutOffAt: Date | null } | null>;
};

const MAX_EMAIL = 320;

/**
 * Backend-only, for the Ecommerce System's Careers site: whether this email belongs to an active Portal user (not Deleted, access not
 * cut off). Careers uses it to stop someone who works at Bren Raphael's from applying for another job with the same email, and sends
 * them to the Portal instead. The answer is one boolean: nothing else about the user leaves the Portal. POST, so the email stays out
 * of URLs and request logs.
 */
export async function handleStaffEmail(request: Request, ports: Ports, now: Date = new Date()): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    const credentials = parseBasicCredentials(request.headers.get("authorization"));
    const system = credentials?.name === "Ecommerce" ? await ports.findSystemByName(credentials.name) : null;
    if (!credentials || !system?.backendSecretHash || !safeEqual(hashToken(credentials.secret), system.backendSecretHash)) {
      return Response.json({ error: "invalid_client" }, { status: 401, headers });
    }
    const body: unknown = await request.json().catch(() => null);
    const raw = body && typeof body === "object" && "email" in body ? body.email : undefined;
    const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    if (!email || email.length > MAX_EMAIL) return Response.json({ error: "invalid_request" }, { status: 400, headers });
    const user = await ports.findUserByEmail(email);
    return Response.json({ staff: user !== null && !isRefused(user, now) }, { headers });
  } catch {
    return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers });
  }
}

import { hasLegacyHiringAccess, LEGACY_HRMS_HIRING } from "./hrms-legacy-hiring";
import { parseBasicCredentials } from "./basic";
import { hashToken, safeEqual } from "./tokens";

type Ports = {
  findSystemByName(name: string): Promise<{ id: string; backendSecretHash: string | null } | null>;
  listEligibleStaff(systemId: string): Promise<{ id: string; username: string; email?: string; name: string; role?: string; modules: string[] }[]>;
  /** Display names for the given Portal user ids, whichever System they hold grants in. Deleted users are left out. */
  listNamesByIds(ids: string[]): Promise<{ id: string; name: string }[]>;
};

const MAX_IDS = 200;

/** `undefined` when the body asks for the directory, `null` when `ids` is present but invalid, else the de-duplicated ids. */
async function readIds(request: Request): Promise<string[] | null | undefined> {
  const body: unknown = await request.clone().json().catch(() => null);
  if (!body || typeof body !== "object" || !("ids" in body) || body.ids === undefined) return undefined;
  const ids = body.ids;
  if (!Array.isArray(ids) || ids.length > MAX_IDS || !ids.every((id): id is string => typeof id === "string" && id.trim() !== "" && id.length <= 64)) return null;
  return [...new Set(ids)];
}

/**
 * Backend-only directory. A System may enumerate grants only in its own System. Each Staff member carries a display `name`;
 * HRMS needs it for its Interviewer picker (fjdvm/hrms#268). The work `email` lets CREOMS email Managers about a Customer's
 * cancel request waiting for them (owner's decision, 2026-12-06). A body `{ ids }` instead returns `{ id, name }` for just
 * those users, for naming POS accounts.
 */
export async function handleRecipients(request: Request, ports: Ports): Promise<Response> {
  const headers = { "Cache-Control": "no-store" };
  try {
    const credentials = parseBasicCredentials(request.headers.get("authorization"));
    const system = credentials ? await ports.findSystemByName(credentials.name) : null;
    if (!credentials || !system?.backendSecretHash || !safeEqual(hashToken(credentials.secret), system.backendSecretHash)) {
      return Response.json({ error: "invalid_client" }, { status: 401, headers });
    }
    const ids = await readIds(request);
    if (ids === null) return Response.json({ error: "invalid_request" }, { status: 400, headers });
    // Naming POS accounts must not depend on a grant in the asking System, so this path returns id and name only.
    if (ids) return Response.json({ staff: ids.length ? await ports.listNamesByIds(ids) : [] }, { headers });
    const staff = await ports.listEligibleStaff(system.id);
    return Response.json({ staff: credentials.name === "HRMS"
      ? staff.map((user) => ({ ...user, modules: hasLegacyHiringAccess(user.modules)
        ? [...user.modules, LEGACY_HRMS_HIRING] : user.modules }))
      : staff }, { headers });
  } catch {
    return Response.json({ error: "temporarily_unavailable" }, { status: 503, headers });
  }
}

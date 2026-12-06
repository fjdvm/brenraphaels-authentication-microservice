import { z } from "zod";
import type { AuditEventInput } from "@/lib/audit/events";
import { authenticateHrms } from "../integrations/hrms-auth";
import { CUTOFF_REASONS, isDisabled } from "./rule";
import type { CutOffStore } from "./store";

const text = z.string().trim().min(1).max(250);
const schema = z.object({
  reference: z.string().regex(/^RQ-\d{4,}$/).max(50).optional(),
  workEmail: z.email().max(254).transform(value => value.toLowerCase()),
  reason: z.enum(CUTOFF_REASONS),
  requestedBy: z.object({ name: text }),
});

export type CutOffPorts = CutOffStore & { audit(event: AuditEventInput): Promise<void>; now(): Date };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const HRMS = { id: "hrms", name: "HRMS" };

/**
 * HRMS switches a User's access off at once. Repeating a call is safe, a Deleted User changes nothing, and the last working
 * Administrator is refused. Everything the call changes is a stored moment checked at validation time: no job, nothing pushed.
 */
export async function handleCutOff(request: Request, ports: CutOffPorts): Promise<Response> {
  try {
    const system = await authenticateHrms(request, ports.findSystemByName);
    if (!system) return json({ error: "invalid_client" }, 401);
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return json({ error: "invalid-request" }, 400);
    const { reference, workEmail, reason, requestedBy } = parsed.data;
    const user = await ports.findUser(system.id, reference, workEmail);
    if (!user) return json({ error: "not-found" }, 404);
    const now = ports.now();
    if (user.isDeleted) return json({ status: "deleted" });
    if (isDisabled(user.cutOffAt, now)) return json({ status: "disabled", cutOffAt: user.cutOffAt!.toISOString() });
    const event = { action: "user.access_cutoff_requested", targetUserId: user.id, systemActor: HRMS } as const;
    const stored = await ports.setCutOff(user.id, now, now, reason, requestedBy.name);
    if (!stored) {
      // Nothing changed: either the last working Administrator, or another call got there first.
      await ports.audit({ ...event, outcome: "FAILURE", detail: `${reason}: refused, last working Administrator` });
      return json({ error: "last-administrator" }, 409);
    }
    await ports.audit({ ...event, outcome: "SUCCESS", detail: reason });
    return json({ status: "disabled", cutOffAt: stored.toISOString() });
  } catch {
    return json({ error: "temporarily_unavailable" }, 503);
  }
}

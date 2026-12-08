import type { AuditEventInput } from "@/lib/audit/events";
import type { Notifier } from "../notifications/notifications";
import { noticeAdministrators } from "./notice";
import { HRMS, json, resolveRequest, setSchema } from "./request";
import { isDisabled } from "./rule";
import type { CutOffStore } from "./store";

export type CutOffPorts = CutOffStore & { audit(event: AuditEventInput): Promise<void>; notify: Notifier; now(): Date };

/**
 * HRMS sets, or replaces, a User's access cut-off: now, or a future ISO instant (a past one counts as now). Repeating a call is safe,
 * a Deleted User changes nothing, and the last working Administrator is refused. The cut-off is a stored moment checked at
 * validation time: no job, nothing pushed to the Systems, so it keeps applying even if HRMS is down.
 */
export async function handleCutOff(request: Request, ports: CutOffPorts): Promise<Response> {
  try {
    const resolved = await resolveRequest(request, ports, setSchema);
    if ("response" in resolved) return resolved.response;
    const { body: { reason, requestedBy, cutOffAt }, user } = resolved;
    const now = ports.now();
    if (user.isDeleted) return json({ status: "deleted" });
    if (isDisabled(user.cutOffAt, now)) return json({ status: "disabled", cutOffAt: user.cutOffAt!.toISOString() });
    const moment = cutOffAt && new Date(cutOffAt) > now ? new Date(cutOffAt) : now;
    const event = { action: "user.access_cutoff_requested", targetUserId: user.id, systemActor: HRMS } as const;
    const stored = await ports.setCutOff(user.id, moment, now, reason, requestedBy.name);
    if (!stored) {
      // Nothing changed: either the last working Administrator, or another call got there first.
      await ports.audit({ ...event, outcome: "FAILURE", detail: `${reason}: refused, last working Administrator` });
      return json({ error: "last-administrator" }, 409);
    }
    const scheduled = stored.getTime() > now.getTime();
    await ports.audit({ ...event, outcome: "SUCCESS", detail: scheduled ? `${reason}: scheduled` : reason });
    await noticeAdministrators(ports, user.username, scheduled ? "scheduled" : "now", stored);
    return json({ status: scheduled ? "scheduled" : "disabled", cutOffAt: stored.toISOString() });
  } catch {
    return json({ error: "temporarily_unavailable" }, 503);
  }
}

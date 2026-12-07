import { HRMS, json, resolveRequest, withdrawSchema } from "./request";
import type { CutOffPorts } from "./endpoint";

/**
 * HRMS withdraws a cut-off, which re-enables a User it had disabled. Safe to repeat for any non-Deleted User: with no cut-off the answer
 * is `active` and nothing is logged. Only a User's access moment changes; Username, Email, password and AccessGrants never do.
 */
export async function handleWithdraw(request: Request, ports: CutOffPorts): Promise<Response> {
  try {
    const resolved = await resolveRequest(request, ports, withdrawSchema);
    if ("response" in resolved) return resolved.response;
    const { user } = resolved;
    if (user.isDeleted) return json({ status: "deleted" });
    if (await ports.clearCutOff(user.id)) {
      await ports.audit({ action: "user.access_cutoff_withdrawn", targetUserId: user.id, systemActor: HRMS, outcome: "SUCCESS" });
    }
    return json({ status: "active" });
  } catch {
    return json({ error: "temporarily_unavailable" }, 503);
  }
}

import type { Deactivation } from "@/lib/validations/cutoff";
import { deactivationDetail, eligibleActor, refuse, type ManualPorts, type ManualResult } from "./manual";
import { isDisabled } from "./rule";

const ACTION = "user.access_cutoff_requested";

/**
 * An Administrator deactivates a User by hand, now or at a future Manila moment, reusing #343's cut-off with no second state. A new
 * cut-off replaces an earlier one that has not happened yet, including one HRMS set. Refused: yourself, a Deleted User, someone already
 * Deactivated, and the last working Administrator. Username, Email, password and AccessGrants never change.
 */
export async function deactivateUser(targetId: string, administratorId: string, input: Deactivation, ports: ManualPorts): Promise<ManualResult> {
  const checked = await eligibleActor(ports, administratorId);
  if ("refusal" in checked) return refuse(ports, ACTION, administratorId, null, checked.refusal);
  const { actor } = checked;
  const refusal = (error: string, detail: string, exists = true) => refuse(ports, ACTION, administratorId, exists ? targetId : null, { error, detail, known: true });

  const target = await ports.findTarget(targetId);
  if (!target) return refusal("That User no longer exists.", "Target User not found", false);
  if (targetId === administratorId) return refusal("You cannot deactivate your own User.", "Attempted to deactivate own User");
  if (target.isDeleted) return refusal("A Deleted User cannot be deactivated. Restore them first.", "Target is Deleted");

  const now = ports.now();
  if (isDisabled(target.cutOffAt, now)) return refusal(`${target.username} is already deactivated. Reactivate them first.`, "Target is already deactivated");

  const moment = input.cutOffAt ?? now;
  const stored = await ports.setCutOff(targetId, moment, now, input.reason, actor.displayName, input.remark);
  // Nothing changed: the last working Administrator, or another call got there first.
  if (!stored) return refusal("The last Administrator cannot be deactivated.", "Refused, last working Administrator");
  ports.startNotice(stored.delivery);

  const replaced = target.cutOffAt !== null;
  await ports.audit({
    action: ACTION,
    outcome: "SUCCESS",
    actorId: administratorId,
    targetUserId: targetId,
    detail: deactivationDetail(input.reason, input.remark, stored.moment, now, replaced),
  });

  return { ok: true, username: target.username };
}

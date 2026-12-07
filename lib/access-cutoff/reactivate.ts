import { eligibleActor, refuse, type ManualPorts, type ManualResult } from "./manual";

const ACTION = "user.access_cutoff_withdrawn";

/**
 * An Administrator reactivates a User by hand: clears the cut-off whether it has passed or not, so sign-in works again with the same
 * password and Module access, and a cut-off that has not happened yet is cancelled. It works on one HRMS set, for when HRMS is unreachable.
 */
export async function reactivateUser(targetId: string, administratorId: string, ports: ManualPorts): Promise<ManualResult> {
  const checked = await eligibleActor(ports, administratorId);
  if ("refusal" in checked) return refuse(ports, ACTION, administratorId, null, checked.refusal);
  const refusal = (error: string, detail: string, exists = true) => refuse(ports, ACTION, administratorId, exists ? targetId : null, { error, detail, known: true });

  const target = await ports.findTarget(targetId);
  if (!target) return refusal("That User no longer exists.", "Target User not found", false);
  const delivery = target.isDeleted || target.cutOffAt === null ? null : await ports.clearCutOff(targetId, ports.now(), checked.actor.displayName);
  if (!delivery) return refusal(`${target.username} is not deactivated.`, "Target had no cut-off to reactivate");
  ports.startNotice(delivery);

  await ports.audit({ action: ACTION, outcome: "SUCCESS", actorId: administratorId, targetUserId: targetId, detail: `Reactivated ${target.username}` });

  return { ok: true, username: target.username };
}

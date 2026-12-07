import { canWrite } from "@/lib/auth/role-authority";
import type { AuditEventInput } from "@/lib/audit/events";

export type LiftPorts = {
  /** The acting User as stored right now, so a demoted, Deleted or CEO actor is refused. */
  findActor(id: string): Promise<{ isDeleted: boolean; roleName: string } | null>;
  findTarget(id: string): Promise<{ username: string; isDeleted: boolean; hasCutOff: boolean } | null>;
  /** Clears the cut-off of a non-Deleted User. Returns false when there was nothing to clear. */
  clearCutOff(id: string): Promise<boolean>;
  audit(event: AuditEventInput): Promise<void>;
};

export type LiftResult = { ok: true; username: string } | { ok: false; error: string };

/**
 * An Administrator lifts a disable or a scheduled cut-off by hand, for a User HRMS cannot reach. Authority is re-checked here: only
 * Full access writes (ADR-0006), so a CEO is refused even if the request is forged. Username, Email, password and AccessGrants never change.
 */
export async function liftCutOff(targetId: string, administratorId: string, ports: LiftPorts): Promise<LiftResult> {
  // Ids come from a form field: only reference a User in the log once it is known to exist.
  let targetExists = false;
  const fail = async (error: string, detail: string, known = true): Promise<LiftResult> => {
    await ports.audit({
      action: "user.access_cutoff_lifted",
      outcome: "FAILURE",
      actorId: known ? administratorId : null,
      targetUserId: targetExists ? targetId : null,
      detail,
    });
    return { ok: false, error };
  };

  const actor = await ports.findActor(administratorId);

  if (!actor || actor.isDeleted || !canWrite(actor.roleName)) {
    return fail("You are not allowed to manage Users.", "Actor does not have Full access", actor !== null);
  }

  const target = await ports.findTarget(targetId);

  if (!target) return fail("That User no longer exists.", "Target User not found");

  targetExists = true;

  if (target.isDeleted || !target.hasCutOff || !(await ports.clearCutOff(targetId))) {
    return fail(`${target.username} has no access cut-off to lift.`, "Target had no cut-off to lift");
  }

  await ports.audit({
    action: "user.access_cutoff_lifted",
    outcome: "SUCCESS",
    actorId: administratorId,
    targetUserId: targetId,
    detail: `Lifted the access cut-off for ${target.username}`,
  });

  return { ok: true, username: target.username };
}

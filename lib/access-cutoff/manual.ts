import { canWrite } from "@/lib/auth/role-authority";
import type { StatusDelivery } from "@/lib/account-requests/delivery";
import type { AuditEventInput } from "@/lib/audit/events";
import { formatCutOffMoment } from "./display";
import type { CutOffReason } from "./rule";

/** What the manual Deactivate and Reactivate rules need from the database and the log. Shared by both. */
export type ManualPorts = {
  /** The acting User as stored right now, so a demoted, Deleted or CEO actor is refused. */
  findActor(id: string): Promise<{ isDeleted: boolean; roleName: string; displayName: string } | null>;
  findTarget(id: string): Promise<{ username: string; isDeleted: boolean; cutOffAt: Date | null } | null>;
  /**
   * The shared #343 cut-off, with the last-Administrator guard in the same statement, and its notice to HRMS saved in that statement
   * too. The notice never carries the remark. Null when nothing changed.
   */
  setCutOff(userId: string, moment: Date, now: Date, reason: CutOffReason, actor: string, remark: string): Promise<{ moment: Date; delivery: StatusDelivery } | null>;
  /** Clears the cut-off of a non-Deleted User, passed or not, and saves the "reactivated" notice in the same statement. Null when there was nothing to clear. */
  clearCutOff(id: string, now: Date, actor: string): Promise<StatusDelivery | null>;
  /** Sends a committed notice to HRMS in the background, retrying until it is acknowledged. The Administrator's own action never repeats the in-app notice. */
  startNotice(delivery: StatusDelivery): void;
  audit(event: AuditEventInput): Promise<void>;
  now(): Date;
};

export type ManualResult = { ok: true; username: string } | { ok: false; error: string };

type Actor = NonNullable<Awaited<ReturnType<ManualPorts["findActor"]>>>;
type Refusal = { error: string; detail: string; known: boolean };

/** Authority is re-checked on the server: only Full access writes (ADR-0006), so a CEO or any other role is refused even if forged. */
export async function eligibleActor(ports: ManualPorts, administratorId: string): Promise<{ actor: Actor } | { refusal: Refusal }> {
  const actor = await ports.findActor(administratorId);

  if (!actor || actor.isDeleted || !canWrite(actor.roleName)) {
    return { refusal: { error: "You are not allowed to manage Users.", detail: "Actor does not have Full access", known: actor !== null } };
  }

  return { actor };
}

/** Records a refusal. Ids come from a form field, so a User is only referenced once it is known to exist. */
export async function refuse(
  ports: ManualPorts,
  action: "user.access_cutoff_requested" | "user.access_cutoff_withdrawn",
  administratorId: string,
  targetId: string | null,
  { error, detail, known }: Refusal,
): Promise<ManualResult> {
  await ports.audit({ action, outcome: "FAILURE", actorId: known ? administratorId : null, targetUserId: targetId, detail });

  return { ok: false, error };
}

/** The log line for a Deactivate: what happened, why, and the remark (the log is the only place the remark is kept). */
export function deactivationDetail(reason: CutOffReason, remark: string, moment: Date, now: Date, replaced: boolean): string {
  const scheduled = moment.getTime() > now.getTime();
  const what = scheduled ? `Scheduled deactivation, access ends ${formatCutOffMoment(moment)}` : "Deactivated";

  return `${replaced ? "Replaced the earlier cut-off: " : ""}${what} (${reason}): ${remark}`;
}



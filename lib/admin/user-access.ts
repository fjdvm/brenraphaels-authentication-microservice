import { moduleLabel } from "@/lib/utils/ui-label";
import { z } from "zod";

import { MANAGEMENT_REFUSAL } from "./management-module";
import type { AuditEventInput } from "@/lib/audit/events";
import type { Notifier } from "@/lib/notifications/notifications";
import type { FieldErrors } from "@/lib/validations/user";

export type ModuleRef = { system: string; name: string };

export type AccessStore = {
  findUser(id: string): Promise<{ id: string; roleId: string; isDeleted: boolean } | null>;
  roleExists(roleId: string): Promise<boolean>;
  /** How many of the given Module ids exist. */
  countModules(moduleIds: string[]): Promise<number>;
  /** Whether the selection gives the Management Module to a Role other than Manager or CEO. */
  managementBlocked(roleId: string, moduleIds: string[]): Promise<boolean>;
  /**
   * One transaction: set the Role, revoke active grants missing from `moduleIds`
   * (keeping them as history) and create grants for newly checked Modules. Never
   * leaves two active grants for one User and Module, even under concurrent calls.
   */
  apply(input: {
    userId: string;
    roleId: string;
    moduleIds: string[];
    actorId: string;
  }): Promise<{
    roleChange: { from: string; to: string } | null;
    /** The Modules this save actually granted and revoked. */
    granted: ModuleRef[];
    revoked: ModuleRef[];
  }>;
};

export type AccessPorts = {
  store: AccessStore;
  audit(event: AuditEventInput): Promise<void>;
  notify: Notifier;
};

export type UpdateAccessInput = {
  userId: string;
  roleId: string;
  moduleIds: string[];
};

export type UpdateAccessResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: FieldErrors };

const updateAccessSchema = z.object({
  userId: z.string().trim().min(1),
  roleId: z.string().trim().min(1, "Choose a Role."),
  moduleIds: z.array(z.string().min(1)).transform((ids) => [...new Set(ids)]),
});

const moduleList = (modules: ModuleRef[]) =>
  modules
    .map((module) => `${module.system} ${moduleLabel(module.system, module.name)}`)
    .sort()
    .join(", ");

const plural = (count: number) => `${count} Module${count === 1 ? "" : "s"}`;

/**
 * Applies the Administrator's Module checkboxes and Role to an existing User. The
 * submitted Modules are the User's complete desired access; a Role change never
 * touches grants, because only AccessGrants decide access.
 */
export async function updateUserAccess(
  input: UpdateAccessInput,
  administrator: { id: string },
  ports: AccessPorts,
): Promise<UpdateAccessResult> {
  const { store, audit, notify } = ports;
  const actorId = administrator.id;
  // Only a User that exists may be the log target; an unknown id would break the audit foreign key.
  let targetUserId: string | null = null;
  const fail = async (
    detail: string,
    error: string,
    fieldErrors?: FieldErrors,
  ): Promise<UpdateAccessResult> => {
    await audit({ action: "user.access_update", outcome: "FAILURE", actorId, targetUserId, detail });
    return { ok: false, error, fieldErrors };
  };

  const parsed = updateAccessSchema.safeParse(input);

  if (!parsed.success) {
    return fail("Invalid access update", "Check the highlighted fields and try again.", {
      roleId: "Choose a Role.",
    });
  }

  const { userId, roleId, moduleIds } = parsed.data;
  const user = await store.findUser(userId);
  targetUserId = user ? user.id : null;

  if (!user) {
    return fail("User not found", "That User no longer exists.");
  }

  if (user.isDeleted) {
    return fail("User is Deleted", "A Deleted User's access cannot be changed. Restore them first.");
  }

  const fieldErrors: FieldErrors = {};

  if (!(await store.roleExists(roleId))) {
    fieldErrors.roleId = "Choose a valid Role.";
  }

  if (moduleIds.length > 0 && (await store.countModules(moduleIds)) !== moduleIds.length) {
    fieldErrors.moduleIds = "One of the selected Modules no longer exists. Reload and select again.";
  }

  if (!fieldErrors.roleId && !fieldErrors.moduleIds && (await store.managementBlocked(roleId, moduleIds))) {
    fieldErrors.moduleIds = MANAGEMENT_REFUSAL;
  }

  if (Object.keys(fieldErrors).length > 0) {
    return fail("Invalid Role or Module selection", "Check the highlighted fields and try again.", fieldErrors);
  }

  let outcome: Awaited<ReturnType<AccessStore["apply"]>>;

  try {
    outcome = await store.apply({ userId, roleId, moduleIds, actorId });
  } catch (error) {
    console.error("Could not save User access", error);
    return fail("Saving access failed", "The changes were not saved. Reload the page and try again.");
  }

  const log = (action: AuditEventInput["action"], detail: string) =>
    audit({ action, outcome: "SUCCESS", actorId, targetUserId: userId, detail });

  const { granted, revoked, roleChange } = outcome;

  if (granted.length > 0) await log("access.grant", `${plural(granted.length)} granted`);
  if (revoked.length > 0) await log("access.revoke", `${plural(revoked.length)} revoked`);
  if (roleChange) {
    await log("user.role_change", `${roleChange.from} → ${roleChange.to}`);
  }

  // The affected User hears about an Administrator's change, never about their own.
  if (userId !== actorId) {
    if (granted.length > 0 || revoked.length > 0) {
      await notify({
        userId,
        type: "access.changed",
        title: "Your access changed",
        body: [
          granted.length > 0 ? `Granted: ${moduleList(granted)}.` : null,
          revoked.length > 0 ? `Revoked: ${moduleList(revoked)}.` : null,
        ]
          .filter(Boolean)
          .join(" "),
      });
    }

    if (roleChange) {
      await notify({
        userId,
        type: "role.changed",
        title: "Your Role changed",
        body: `An Administrator changed your Role from ${roleChange.from} to ${roleChange.to}.`,
      });
    }
  }

  return { ok: true };
}

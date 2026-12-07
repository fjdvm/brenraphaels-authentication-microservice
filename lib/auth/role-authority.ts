/**
 * The only place that maps a Role to access on the Portal's admin screens (ADR-0006).
 * Admin has Full access, CEO has View access, every other Role has none.
 */
export type Access = "full" | "view" | "none";

const ACCESS_BY_ROLE: Readonly<Record<string, Access>> = { Admin: "full", CEO: "view" };

/** Manager-level Roles that may also read the shop Settings through the CRMS Portal Settings Module (CEO and Admin through canView). */
const SETTINGS_READER_ROLES: readonly string[] = ["CRMS Manager", "CREOMS Manager", "Manager", "General Manager", "VP", "Vice President"];

export function accessFor(roleName: string): Access {
  return Object.hasOwn(ACCESS_BY_ROLE, roleName) ? ACCESS_BY_ROLE[roleName] : "none";
}

/** Reading an admin page: View or Full. */
export const canView = (roleName: string) => accessFor(roleName) !== "none";

/** Any write: Full only. A CEO is refused with 403. */
export const canWrite = (roleName: string) => accessFor(roleName) === "full";

/** The Roles that may open Audit log retention and download System Logs as JSON; the ones its emails go to. */
export const LOG_RETENTION_ROLES: readonly string[] = ["Admin", "CEO", "VP", "Vice President"];

/** Opening Audit log retention and downloading from it. Deleting there is a write: canWrite, Admin only. */
export const canOpenLogRetention = (roleName: string) => LOG_RETENTION_ROLES.includes(roleName);

/** Reading the shop Settings: admin screens' viewers plus the CRMS managers who use them. */
export const canReadShopSettings = (roleName: string) =>
  canView(roleName) || SETTINGS_READER_ROLES.includes(roleName);

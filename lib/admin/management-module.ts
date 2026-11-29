/** The CRMS Module for Commerce Settings (Payment and Delivery Management) (fjdvm/epic-crms#577). */
export const MANAGEMENT_MODULE = "Management";

/**
 * Only these Roles may hold it: every Manager-level Role (CEO and VP included) and Admin, who acts as a
 * Manager in CREOMS. Staff and any other Role never can, whatever the Admin ticks.
 */
export const MANAGEMENT_ROLES: readonly string[] = [
  "CRMS Manager", "CREOMS Manager", "Manager", "General Manager", "CEO", "VP", "Vice President", "Admin", "Super Admin",
];

export const MANAGEMENT_REFUSAL = "The Management Module can only be given to a Manager-level Role or an Admin.";

/** True when the Module selection includes Management and the Role is not allowed to hold it. */
export function managementRefused(roleName: string | null, selectsManagement: boolean): boolean {
  return selectsManagement && !(roleName !== null && MANAGEMENT_ROLES.includes(roleName));
}

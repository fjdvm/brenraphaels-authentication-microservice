import { MANAGEMENT_MODULE, managementRefused } from "./management-module";
import type { SelectableSystem } from "./module-selection";

/**
 * Roles that work in one System only. Any Role not listed (Admin, CEO, VP, General Manager,
 * Staff/Employee) may be given every System. Names are the stored ones: "CRMS" shows as CREOMS.
 * Only the Add new user and Edit access screens apply this; the server does not.
 */
const ROLE_SYSTEMS: Readonly<Record<string, readonly string[]>> = {
  "CRMS Manager": ["CRMS"],
  "CREOMS Manager": ["CRMS"],
  "POS Manager": ["POS"],
  Cashier: ["POS"],
  "HRMS Manager": ["HRMS"],
  "IMS Manager": ["IMS"],
  "QA Officer": ["IMS"],
  "Head Cook": ["IMS"],
};

/** With no Role chosen yet nothing is limited. */
export function isSystemAllowed(roleName: string | null | undefined, systemName: string): boolean {
  if (!roleName || !Object.hasOwn(ROLE_SYSTEMS, roleName)) return true;
  return ROLE_SYSTEMS[roleName].includes(systemName);
}

/**
 * CREOMS Modules only Manager-level Roles may hold: Management, and Returns (shown in CREOMS as Refund requests;
 * owner's decision, 2026-12-13). Only these screens apply it; CREOMS also hides Refund requests from Staff.
 */
const MANAGER_ONLY_CRMS_MODULES: readonly string[] = [MANAGEMENT_MODULE, "Returns"];

/** A Module is allowed when its System is, and CREOMS Management and Returns only for Manager-level Roles. */
export function isModuleAllowed(roleName: string | null | undefined, systemName: string, moduleName: string): boolean {
  if (!isSystemAllowed(roleName, systemName)) return false;
  if (roleName && systemName === "CRMS" && MANAGER_ONLY_CRMS_MODULES.includes(moduleName)) return !managementRefused(roleName, true);
  return true;
}

/** The Systems with only the Modules this Role may hold. */
export function allowedSystems(roleName: string | null | undefined, systems: readonly SelectableSystem[]): SelectableSystem[] {
  return systems.map((system) => ({
    ...system,
    modules: system.modules.filter((module) => isModuleAllowed(roleName, system.name, module.name)),
  }));
}

/** Drops every selected Module this Role may not hold. */
export function pruneToRole(roleName: string | null | undefined, systems: readonly SelectableSystem[], selected: readonly string[]): string[] {
  const allowed = new Set(allowedSystems(roleName, systems).flatMap((system) => system.modules.map((module) => module.id)));
  const known = new Set(systems.flatMap((system) => system.modules.map((module) => module.id)));
  return selected.filter((id) => allowed.has(id) || !known.has(id));
}

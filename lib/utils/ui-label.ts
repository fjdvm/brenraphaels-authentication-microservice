/**
 * The product is named CREOMS on screen. The stored System, Role and audit Source names still say
 * "CRMS", and integrations match on them, so only what a person reads is renamed, never the value.
 */
export function uiLabel(text: string): string {
  return text.replace(/\bCRMS\b/g, "CREOMS");
}

/** Stored Module names shown under the name the System's sidebar uses. Display only: grants and integrations keep the stored name. */
const MODULE_LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  CRMS: { Dashboard: "Overview", Tickets: "Customer Support" },
};

export function moduleLabel(systemName: string, moduleName: string): string {
  return MODULE_LABELS[systemName]?.[moduleName] ?? moduleName;
}

/** The CREOMS sidebar order, by stored Module name. Other Systems keep the order they are given. */
const MODULE_ORDER: Readonly<Record<string, readonly string[]>> = {
  CRMS: ["Dashboard", "Customer Profiles", "Orders", "Senior/PWD", "Payments", "Fulfilment", "Returns", "Tickets", "Feedback", "Reports", "Management"],
};

/** A System's Modules in the order its sidebar shows them; unknown names keep their order after the known ones. */
export function sortModules<T extends { name: string }>(systemName: string, modules: readonly T[]): T[] {
  const order = MODULE_ORDER[systemName];
  if (!order) return [...modules];
  const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length);
  return [...modules].sort((a, b) => rank(a.name) - rank(b.name));
}

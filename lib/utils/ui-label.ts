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

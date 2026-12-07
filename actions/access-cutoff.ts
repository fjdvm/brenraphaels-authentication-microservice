"use server";

import { revalidatePath } from "next/cache";

import { deactivateUser } from "@/lib/access-cutoff/deactivate";
import { createProductionManualPorts } from "@/lib/access-cutoff/manual.server";
import { reactivateUser } from "@/lib/access-cutoff/reactivate";
import type { LifecycleFormState } from "@/lib/admin/user-lifecycle-state";
import { requireFullAccess } from "@/lib/auth/session";
import { invalidatePortalReads } from "@/lib/cache/portal-reads";
import { parseDeactivation, type DeactivationInput } from "@/lib/validations/cutoff";

function refresh() {
  revalidatePath("/admin/users");
  revalidatePath("/admin/system-logs");
  invalidatePortalReads();
}

/** Deactivate a User now or later. A CEO has View access, so `requireFullAccess` refuses them with 403 before anything runs. */
export async function deactivateUserAction(userId: string, input: DeactivationInput): Promise<LifecycleFormState> {
  const administrator = await requireFullAccess();
  const ports = createProductionManualPorts();
  const checked = parseDeactivation(input, ports.now());

  if (!checked.ok) return { error: checked.error };

  try {
    const result = await deactivateUser(String(userId ?? ""), administrator.id, checked.value, ports);

    return { error: result.ok ? null : result.error };
  } finally {
    refresh();
  }
}

/** Reactivate a User: clears the cut-off, passed or not. Same authority rule as Deactivate. */
export async function reactivateUserAction(userId: string): Promise<LifecycleFormState> {
  const administrator = await requireFullAccess();

  try {
    const result = await reactivateUser(String(userId ?? ""), administrator.id, createProductionManualPorts());

    return { error: result.ok ? null : result.error };
  } finally {
    refresh();
  }
}

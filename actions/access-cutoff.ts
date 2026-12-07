"use server";

import { revalidatePath } from "next/cache";

import { liftCutOff } from "@/lib/access-cutoff/lift";
import { createProductionLiftPorts } from "@/lib/access-cutoff/lift.server";
import type { LifecycleFormState } from "@/lib/admin/user-lifecycle-state";
import { requireFullAccess } from "@/lib/auth/session";
import { invalidatePortalReads } from "@/lib/cache/portal-reads";

/** Lift a disable or a scheduled cut-off. A CEO has View access, so `requireFullAccess` refuses them with 403 before anything runs. */
export async function liftCutOffAction(userId: string): Promise<LifecycleFormState> {
  const administrator = await requireFullAccess();

  try {
    const result = await liftCutOff(String(userId ?? ""), administrator.id, createProductionLiftPorts());

    revalidatePath("/admin/users");
    revalidatePath("/admin/system-logs");

    return { error: result.ok ? null : result.error };
  } finally {
    invalidatePortalReads();
  }
}

"use server";

import { revalidatePath } from "next/cache";
import { requireFullAccess } from "@/lib/auth/session";
import { invalidatePortalReads } from "@/lib/cache/portal-reads";
import { bulkCreateAccountRequests } from "@/lib/account-requests/bulk.server";

/** Creates the selected Account requests' accounts, each on its own. Administrator only; results come back in the response. */
export async function bulkCreateRequestsAction(ids: string[]) {
  const administrator = await requireFullAccess();
  const result = await bulkCreateAccountRequests(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [], administrator);
  revalidatePath("/admin/account-requests");
  revalidatePath("/admin/users");
  invalidatePortalReads();
  return result;
}

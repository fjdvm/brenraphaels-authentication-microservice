import "server-only";

import { headers } from "next/headers";

import { clientAddressFrom } from "./client-address";

/** The trusted client address of the current request, or null outside a request. */
export async function clientAddress(): Promise<string | null> {
  try {
    return clientAddressFrom((await headers()).get("x-forwarded-for"));
  } catch {
    return null;
  }
}

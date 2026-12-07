import { isIP } from "node:net";

/**
 * The address a request came from. Container Apps ingress appends the address it saw
 * to X-Forwarded-For, so only the rightmost entry is trusted; earlier entries are
 * written by the client and never used, even when the rightmost one is unusable.
 */
export function clientAddressFrom(forwardedFor: string | null): string | null {
  const last = forwardedFor?.split(",").at(-1)?.trim();
  return last && isIP(last) ? last : null;
}

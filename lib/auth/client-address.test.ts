import { describe, expect, it } from "vitest";

import { clientAddressFrom } from "./client-address";

describe("clientAddressFrom", () => {
  it("trusts only the hop the ingress appended, the rightmost one", () => {
    expect(clientAddressFrom("1.2.3.4, 203.0.113.9")).toBe("203.0.113.9");
  });

  it("reads a single address", () => {
    expect(clientAddressFrom("203.0.113.9")).toBe("203.0.113.9");
  });

  it("has no address without the header", () => {
    expect(clientAddressFrom(null)).toBeNull();
    expect(clientAddressFrom("")).toBeNull();
  });

  it("never falls back to an earlier, client-written hop", () => {
    expect(clientAddressFrom("1.2.3.4, not-an-ip")).toBeNull();
  });

  it("passes IPv6 through", () => {
    expect(clientAddressFrom("2001:db8::1")).toBe("2001:db8::1");
  });
});

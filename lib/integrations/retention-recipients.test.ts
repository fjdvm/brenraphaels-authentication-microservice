import { describe, expect, it, vi } from "vitest";

import { handleRetentionRecipients } from "./retention-recipients";

const request = (authorization?: string) => new Request("https://portal.example/api/integrations/retention-recipients", { headers: authorization ? { authorization } : {} });
const recipients = [{ email: "ceo@example.com", name: "Cee Eo", role: "CEO" }];

describe("the retention recipients endpoint", () => {
  it("lists the Admin, CEO and VP recipients for the shared secret", async () => {
    const response = await handleRetentionRecipients(request("Bearer s3cret"), { secret: "s3cret", listRecipients: async () => recipients });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ recipients });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("refuses a wrong or missing secret, and is off without one configured", async () => {
    const listRecipients = vi.fn(async () => recipients);
    expect((await handleRetentionRecipients(request("Bearer wrong"), { secret: "s3cret", listRecipients })).status).toBe(401);
    expect((await handleRetentionRecipients(request(), { secret: "s3cret", listRecipients })).status).toBe(401);
    expect((await handleRetentionRecipients(request("Bearer "), { secret: "", listRecipients })).status).toBe(401);
    expect(listRecipients).not.toHaveBeenCalled();
  });

  it("answers 503 when the Users can't be read", async () => {
    const response = await handleRetentionRecipients(request("Bearer s3cret"), { secret: "s3cret", listRecipients: async () => { throw new Error("db"); } });
    expect(response.status).toBe(503);
  });
});

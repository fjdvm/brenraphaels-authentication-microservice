import { describe, expect, it, vi } from "vitest";
import { handleRecipients } from "./recipients";
import { hashToken } from "./tokens";

it("authenticates the System before returning only its eligible Staff and Modules", async () => {
  const list = vi.fn(async () => [{ id: "portal-user-id", username: "ada.staff", email: "ada@brenraphaels.test", name: "Ada Okafor", modules: ["Orders"] }]);
  const ports = {
    findSystemByName: vi.fn(async () => ({ id: "crms-system", backendSecretHash: hashToken("secret") })),
    listEligibleStaff: list,
    listNamesByIds: vi.fn(async () => []),
  };
  const request = (secret: string) => new Request("https://portal.test/api/integrations/recipients", {
    method: "POST", headers: { Authorization: `Basic ${Buffer.from(`CRMS:${secret}`).toString("base64")}` },
  });
  expect((await handleRecipients(request("wrong"), ports)).status).toBe(401);
  expect(list).not.toHaveBeenCalled();
  const response = await handleRecipients(request("secret"), ports);
  expect(await response.json()).toEqual({ staff: [{ id: "portal-user-id", username: "ada.staff", email: "ada@brenraphaels.test", name: "Ada Okafor", modules: ["Orders"] }] });
  expect(list).toHaveBeenCalledWith("crms-system");
  expect(response.headers.get("cache-control")).toBe("no-store");
});

it("fails closed when the directory is unavailable", async () => {
  const response = await handleRecipients(new Request("https://portal.test", {
    headers: { Authorization: `Basic ${Buffer.from("CRMS:secret").toString("base64")}` },
  }), { findSystemByName: async () => { throw new Error("offline"); }, listEligibleStaff: vi.fn(), listNamesByIds: vi.fn() });
  expect(response.status).toBe(503);
});

it("bridges the old HRMS directory only for holders of all four hiring Modules", async () => {
  const modules = ["Job Postings", "Applications", "Interviews", "Offers"];
  const ports = {
    findSystemByName: async () => ({ id: "hrms", backendSecretHash: hashToken("secret") }),
    listEligibleStaff: async () => [
      { id: "old", username: "old", name: "Migrated User", modules },
      { id: "partial", username: "partial", name: "Partial User", modules: ["Applications"] },
    ],
    listNamesByIds: async () => [],
  };
  const request = (system: string) => new Request("https://portal.test/api/integrations/recipients", {
    headers: { Authorization: `Basic ${Buffer.from(`${system}:secret`).toString("base64")}` },
  });
  const result = await handleRecipients(request("HRMS"), ports);
  expect((await result.json()).staff.map((staff: { modules: string[] }) => staff.modules))
    .toEqual([[...modules, "Recruitment and Hiring"], ["Applications"]]);
  const other = await handleRecipients(request("POS"), ports);
  expect((await other.json()).staff[0].modules).toEqual(modules);
});

describe("naming by id", () => {
  const request = (body: unknown) => new Request("https://portal.test/api/integrations/recipients", {
    method: "POST", headers: { Authorization: `Basic ${Buffer.from("HRMS:secret").toString("base64")}`, "content-type": "application/json" }, body: JSON.stringify(body),
  });
  const ports = () => ({
    findSystemByName: async () => ({ id: "hrms", backendSecretHash: hashToken("secret") }),
    listEligibleStaff: vi.fn(async () => []),
    listNamesByIds: vi.fn(async (ids: string[]) => ids.filter(id => id !== "gone").map(id => ({ id, name: `Name ${id}` }))),
  });

  it("returns only id and name for the asked ids, with no grant needed in the asking System", async () => {
    const p = ports();
    const response = await handleRecipients(request({ ids: ["pos-only", "gone", "pos-only"] }), p);
    expect(await response.json()).toEqual({ staff: [{ id: "pos-only", name: "Name pos-only" }] });
    expect(p.listNamesByIds).toHaveBeenCalledWith(["pos-only", "gone"]);
    expect(p.listEligibleStaff).not.toHaveBeenCalled();
  });

  it("answers an empty list without a lookup and rejects a bad ids value", async () => {
    const p = ports();
    expect(await (await handleRecipients(request({ ids: [] }), p)).json()).toEqual({ staff: [] });
    expect(p.listNamesByIds).not.toHaveBeenCalled();
    for (const ids of ["x", [1], [""], Array.from({ length: 201 }, (_, i) => `u${i}`)]) {
      expect((await handleRecipients(request({ ids }), p)).status).toBe(400);
    }
  });

  it("still requires the System's credentials", async () => {
    const bad = new Request("https://portal.test/api/integrations/recipients", { method: "POST", headers: { Authorization: `Basic ${Buffer.from("HRMS:wrong").toString("base64")}` }, body: JSON.stringify({ ids: ["a"] }) });
    expect((await handleRecipients(bad, ports())).status).toBe(401);
  });
});

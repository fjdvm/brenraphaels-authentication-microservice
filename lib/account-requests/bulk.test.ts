import { describe, expect, it } from "vitest";
import { BULK_LIMIT, BULK_LIMIT_MESSAGE, bulkCreateRequests, splitName, type BulkRequest } from "./bulk";
import { createFromRequest } from "./fulfillment";

/** The real single-create core over an in-memory world, so each skip reason comes from the same code the form uses. */
function world(requests: BulkRequest[], options: { takenEmails?: string[]; failMailFor?: string[] } = {}) {
  const calls: string[] = [];
  const audits: string[] = [];
  let username = 0;
  const byId = new Map(requests.map((request) => [request.id, request]));
  const created: Record<string, { firstName: string; lastName: string; roleId: string; moduleIds: string[] }> = {};
  const ports = {
    findRequests: async (ids: string[]) => ids.map((id) => byId.get(id)).filter((request): request is BulkRequest => Boolean(request)).map((request) => ({ ...request })),
    audit: async (detail: string) => { audits.push(detail); },
    createOne: async (id: string, input: { firstName: string; lastName: string; email: string; roleId: string; moduleIds: string[] }) => {
      calls.push(id);
      const request = byId.get(id)!;
      return createFromRequest(id, input, { id: "admin" }, {
        findRequest: async () => ({ workEmail: request.workEmail, personalEmail: "home@test.ph", status: request.status }),
        loginSent: async () => {},
        provisioning: {
          store: {
            emailExists: async (email) => (options.takenEmails ?? []).includes(email),
            roleExists: async () => true, countModules: async (ids) => ids.length, managementBlocked: async () => false,
            createUser: async (user) => { request.status = "created"; created[id] = user; return { id: `u-${id}`, username: `2026-XX-${String(++username).padStart(3, "0")}`, systemNames: [] }; },
            discardUser: async () => {},
          },
          identity: { create: async () => ({ id: "auth" }), remove: async () => {} },
          mailer: { sendCredentials: async (message) => { if ((options.failMailFor ?? []).includes(message.firstName)) throw new Error("smtp down"); } },
          audit: async () => {}, generatePassword: () => "Temp!1234",
        },
      });
    },
  };
  return { ports, calls, audits, created, byId };
}

let counter = 0;
const request = (over: Partial<BulkRequest> = {}): BulkRequest => {
  counter += 1;
  return { id: `r${counter}`, reference: `RQ-${String(counter).padStart(4, "0")}`, personName: `Ada ${String.fromCharCode(64 + counter % 26 + 1)}person`, workEmail: `ada${counter}@work.test`, roleId: "staff", moduleIds: ["m1", "m2"], status: "new", createdAt: new Date(Date.UTC(2026, 11, 1, counter)), ...over };
};

describe("bulk create of Account requests", () => {
  it("creates every request with its requested Role and Modules, oldest first", async () => {
    const [newest, oldest, middle] = [request({ createdAt: new Date("2026-12-03") }), request({ createdAt: new Date("2026-12-01") }), request({ createdAt: new Date("2026-12-02"), status: "seen" })];
    const w = world([newest, oldest, middle]);
    const result = await bulkCreateRequests([newest.id, oldest.id, middle.id], w.ports);
    expect(w.calls).toEqual([oldest.id, middle.id, newest.id]);
    expect(result).toMatchObject({ ok: true, rows: [{ id: oldest.id, outcome: "created", username: "2026-XX-001" }, { id: middle.id, outcome: "created", username: "2026-XX-002" }, { id: newest.id, outcome: "created", username: "2026-XX-003" }] });
    expect(w.created[oldest.id]).toMatchObject({ roleId: "staff", moduleIds: ["m1", "m2"] });
    expect(w.audits).toEqual(["Bulk create of 3 Account requests: 3 created, 0 skipped."]);
  });

  it("splits a name as the form does and skips a single word with Needs a last name, without creating anything", async () => {
    expect(splitName("Maria Luisa Santos")).toEqual({ firstName: "Maria Luisa", lastName: "Santos" });
    expect(splitName("Madonna")).toBeNull();
    const single = request({ personName: "Madonna" });
    const w = world([single]);
    expect(await bulkCreateRequests([single.id], w.ports)).toMatchObject({ rows: [{ outcome: "skipped", reason: "Needs a last name" }] });
    expect(w.calls).toEqual([]);
  });

  it("skips each problem with its own reason and still creates the rest", async () => {
    const good = request({ createdAt: new Date("2026-12-01") });
    const taken = request({ createdAt: new Date("2026-12-02"), workEmail: "taken@work.test" });
    const created = request({ createdAt: new Date("2026-12-03"), status: "created" });
    const declined = request({ createdAt: new Date("2026-12-04"), status: "declined" });
    const cancelled = request({ createdAt: new Date("2026-12-05"), status: "cancelled" });
    const mail = request({ createdAt: new Date("2026-12-06"), personName: "Mailfail Person" });
    const last = request({ createdAt: new Date("2026-12-07") });
    const w = world([good, taken, created, declined, cancelled, mail, last], { takenEmails: ["taken@work.test"], failMailFor: ["Mailfail"] });
    const result = await bulkCreateRequests([good, taken, created, declined, cancelled, mail, last].map((r) => r.id), w.ports);
    expect(result.ok && result.rows.map((row) => [row.id, row.outcome, row.outcome === "skipped" ? row.reason : "created"])).toEqual([
      [good.id, "created", "created"],
      [taken.id, "skipped", "Email already used"],
      [created.id, "skipped", "Already created"],
      [declined.id, "skipped", "Already declined"],
      [cancelled.id, "skipped", "Cancelled by HR"],
      [mail.id, "skipped", "Could not send login email (account kept)"],
      [last.id, "created", "created"],
    ]);
    expect(w.audits).toEqual(["Bulk create of 7 Account requests: 2 created, 5 skipped."]);
  });

  it("names the real status when a request closed after the list was read", async () => {
    const racing = request();
    const w = world([racing]);
    const read = w.ports.findRequests;
    let first = true;
    w.ports.findRequests = async (ids) => { const rows = await read(ids); if (first) { first = false; return rows; } return rows.map((row) => ({ ...row, status: "cancelled" })); };
    const create = w.ports.createOne;
    w.ports.createOne = async (id, input) => { w.byId.get(id)!.status = "cancelled"; return create(id, input); };
    expect(await bulkCreateRequests([racing.id], w.ports)).toMatchObject({ rows: [{ outcome: "skipped", reason: "Cancelled by HR" }] });
  });

  it("refuses more than 25, an empty selection, and counts a repeated id once", async () => {
    const w = world([]);
    const many = Array.from({ length: BULK_LIMIT + 1 }, (_, i) => `x${i}`);
    expect(await bulkCreateRequests(many, w.ports)).toEqual({ ok: false, error: BULK_LIMIT_MESSAGE });
    expect(BULK_LIMIT_MESSAGE).toBe("Select up to 25 at a time");
    expect(await bulkCreateRequests([], w.ports)).toMatchObject({ ok: false });
    const one = request();
    const w2 = world([one]);
    const result = await bulkCreateRequests([one.id, one.id], w2.ports);
    expect(w2.calls).toEqual([one.id]);
    expect(result.ok && result.rows).toHaveLength(1);
    const exactly = Array.from({ length: BULK_LIMIT }, () => request());
    expect(await bulkCreateRequests(exactly.map((r) => r.id), world(exactly).ports)).toMatchObject({ ok: true });
  });

  it("skips an unknown id and an unexpected failure as Other, never stopping the rest", async () => {
    const boom = request({ createdAt: new Date("2026-12-01") });
    const fine = request({ createdAt: new Date("2026-12-02") });
    const w = world([boom, fine]);
    const create = w.ports.createOne;
    w.ports.createOne = async (id, input) => { if (id === boom.id) throw new Error("db down"); return create(id, input); };
    const result = await bulkCreateRequests([boom.id, fine.id, "ghost"], w.ports);
    expect(result.ok && result.rows.map((row) => [row.id, row.outcome])).toEqual([[boom.id, "skipped"], [fine.id, "created"], ["ghost", "skipped"]]);
    expect(result.ok && result.rows.filter((row) => row.outcome === "skipped").every((row) => row.outcome === "skipped" && row.reason === "Other")).toBe(true);
  });
});

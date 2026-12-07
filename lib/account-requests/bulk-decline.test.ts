import { describe, expect, it } from "vitest";
import { BULK_LIMIT, BULK_LIMIT_MESSAGE } from "./bulk";
import { bulkDeclineRequests, type BulkDeclinePorts } from "./bulk-decline";
import { declineAccountRequest } from "./decline";

type Req = { id: string; reference: string; personName: string; status: string; createdAt: Date };
let n = 0;
const req = (over: Partial<Req> = {}): Req => { n += 1; return { id: `r${n}`, reference: `RQ-${n}`, personName: `Person ${n}`, status: "new", createdAt: new Date(Date.UTC(2026, 11, 1, n)), ...over }; };

/** The real single-decline core over an in-memory world, so every status push is what a single decline would send. */
function world(requests: Req[]) {
  const byId = new Map(requests.map((r) => [r.id, r]));
  const pushes: { reference: string; reason: string; message: string | null }[] = [];
  const audits: string[] = [];
  const order: string[] = [];
  const ports: BulkDeclinePorts = {
    findRequests: async (ids) => ids.map((id) => byId.get(id)).filter((r): r is Req => Boolean(r)).map((r) => ({ ...r })),
    audit: async (detail) => { audits.push(detail); },
    declineOne: async (id, input) => {
      order.push(id);
      const r = byId.get(id)!;
      return declineAccountRequest(id, input, { id: "admin" }, {
        decline: async (_id, parsed) => {
          if (!["new", "seen"].includes(r.status)) return null;
          r.status = "declined";
          pushes.push({ reference: r.reference, reason: parsed.reason, message: parsed.message ?? null });
          return { id: "d", payload: {}, reference: r.reference } as never;
        },
        startDelivery: () => {}, audit: async () => {},
      });
    },
  };
  return { ports, byId, pushes, audits, order };
}

describe("bulk decline of Account requests", () => {
  it("declines every request with the one reason and message, oldest first, each reaching HRMS as a single decline would", async () => {
    const [b, a] = [req({ createdAt: new Date("2026-12-02") }), req({ createdAt: new Date("2026-12-01"), status: "seen" })];
    const w = world([b, a]);
    const result = await bulkDeclineRequests([b.id, a.id], { reason: "Duplicate request", message: "Use RQ-1" }, w.ports);
    expect(w.order).toEqual([a.id, b.id]);
    expect(result).toMatchObject({ ok: true, rows: [{ id: a.id, outcome: "declined" }, { id: b.id, outcome: "declined" }] });
    expect(w.pushes).toEqual([{ reference: a.reference, reason: "Duplicate request", message: "Use RQ-1" }, { reference: b.reference, reason: "Duplicate request", message: "Use RQ-1" }]);
    expect(w.audits).toEqual(["Bulk decline of 2 Account requests: 2 declined, 0 skipped."]);
  });

  it("skips a request created, cancelled or already declined, and never declines it", async () => {
    const [ok, created, cancelled, declined] = [req(), req({ status: "created" }), req({ status: "cancelled" }), req({ status: "declined" })];
    const w = world([ok, created, cancelled, declined]);
    const result = await bulkDeclineRequests([ok, created, cancelled, declined].map((r) => r.id), { reason: "Other" }, w.ports);
    expect(result.ok && result.rows.map((row) => row.outcome === "skipped" ? row.reason : row.outcome)).toEqual(["declined", "Already created", "Cancelled by HR", "Already declined"]);
    expect(w.order).toEqual([ok.id]);
    expect(created.status).toBe("created");
    expect(w.pushes).toHaveLength(1);
  });

  it("names what a request became when it closed after the list was read", async () => {
    const racing = req();
    const w = world([racing]);
    const decline = w.ports.declineOne;
    w.ports.declineOne = async (id, input) => { w.byId.get(id)!.status = "created"; return decline(id, input); };
    expect(await bulkDeclineRequests([racing.id], { reason: "Other" }, w.ports)).toMatchObject({ rows: [{ outcome: "skipped", reason: "Already created" }] });
  });

  it("refuses more than 25, nothing selected, and an invalid reason, before touching any request", async () => {
    const w = world([]);
    expect(await bulkDeclineRequests(Array.from({ length: BULK_LIMIT + 1 }, (_, i) => `x${i}`), { reason: "Other" }, w.ports)).toEqual({ ok: false, error: BULK_LIMIT_MESSAGE });
    expect(await bulkDeclineRequests([], { reason: "Other" }, w.ports)).toMatchObject({ ok: false });
    const one = req();
    const w2 = world([one]);
    expect(await bulkDeclineRequests([one.id], { reason: "  " }, w2.ports)).toMatchObject({ ok: false });
    expect(w2.order).toEqual([]);
  });

  it("skips an unknown id and an unexpected failure as Other, and still declines the rest", async () => {
    const [boom, fine] = [req({ createdAt: new Date("2026-12-01") }), req({ createdAt: new Date("2026-12-02") })];
    const w = world([boom, fine]);
    const decline = w.ports.declineOne;
    w.ports.declineOne = async (id, input) => { if (id === boom.id) throw new Error("db down"); return decline(id, input); };
    const result = await bulkDeclineRequests([boom.id, fine.id, "ghost"], { reason: "Other" }, w.ports);
    expect(result.ok && result.rows.map((row) => [row.id, row.outcome === "skipped" ? row.reason : row.outcome])).toEqual([[boom.id, "Other"], [fine.id, "declined"], ["ghost", "Other"]]);
  });
});

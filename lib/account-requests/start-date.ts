import { z } from "zod";
import { authenticateHrms } from "../integrations/hrms-auth";
import type { AccountRequestPorts } from "./endpoints";

const body = z.object({ startDate: z.iso.date() });

export type StartDateChange =
  | { kind: "changed"; status: string; from: string; to: string }
  | { kind: "same"; status: string }
  | { kind: "closed"; status: string };

export type StartDatePorts = AccountRequestPorts & {
  /** Moves the stored start date of an open request, keeping `neededFrom`. Null when the reference is unknown to the System. */
  changeStartDate(systemId: string, reference: string, startDate: string): Promise<StartDateChange | null>;
};

const headers = { "Cache-Control": "no-store" };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `2026-12-01` as `1 Dec 2026`. */
export function displayDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

/**
 * HRMS tells the Portal that an Employee's start date moved while an Account request is open.
 * The stored start date changes, `neededFrom` does not, Administrators are told once per change, and a
 * repeat of the same date or a closed request changes and notifies nothing (fjdvm/hrms#664).
 */
export async function handleStartDateChange(request: Request, reference: string, ports: StartDatePorts): Promise<Response> {
  try {
    const system = await authenticateHrms(request, ports.findSystemByName);
    if (!system) return json({ error: "invalid_client" }, 401);
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success || !/^RQ-\d{4,}$/.test(reference) || reference.length > 50) return json({ error: "invalid-request" }, 400);

    const result = await ports.changeStartDate(system.id, reference, parsed.data.startDate);
    if (!result) return json({ error: "not-found" }, 404);
    if (result.kind === "closed") return json({ status: result.status === "created" ? "account_created" : result.status }, 409);
    if (result.kind === "same") return json({ status: result.status === "new" ? "requested" : result.status });

    // Best effort, like the new-request notice: an inbox outage must not turn a saved change into a failed call.
    try {
      await Promise.all((await ports.administratorIds()).map(userId => ports.notify({
        userId, type: "account-request.start-date", title: `Start date changed: Account request ${reference}`,
        body: `HR moved the start date from ${displayDate(result.from)} to ${displayDate(result.to)}. The request is still needed from its original date.`,
      })));
    } catch (error) { console.error("Could not notify Administrators of a start date change", error); }
    return json({ status: result.status === "new" ? "requested" : result.status });
  } catch {
    return json({ error: "temporarily_unavailable" }, 503);
  }
}

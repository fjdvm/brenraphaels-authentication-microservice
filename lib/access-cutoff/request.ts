import { z } from "zod";
import { authenticateHrms } from "../integrations/hrms-auth";
import { HRMS_CUTOFF_REASONS } from "./rule";
import type { CutOffUser } from "./store";

const text = z.string().trim().min(1).max(250);
const who = { reference: z.string().regex(/^RQ-\d{4,}$/).max(50).optional(), workEmail: z.email().max(254).transform(value => value.toLowerCase()) };
/** Set or replace: `cutOffAt` is an ISO instant, such as the end of a last working day in Manila time; omitted means now. */
export const setSchema = z.object({ ...who, reason: z.enum(HRMS_CUTOFF_REASONS), requestedBy: z.object({ name: text }), cutOffAt: z.iso.datetime({ offset: true }).optional() });
export const withdrawSchema = z.object(who);

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
export const HRMS = { id: "hrms", name: "HRMS" } as const;

type Finder = { findSystemByName: Parameters<typeof authenticateHrms>[1]; findUser(systemId: string, reference: string | undefined, workEmail: string): Promise<CutOffUser | null> };
/** Shared by set and withdraw: HRMS only, a valid body, and an existing User. Anything else is the finished answer. */
export async function resolveRequest<T extends { reference?: string; workEmail: string }>(request: Request, ports: Finder, schema: z.ZodType<T>): Promise<{ response: Response } | { body: T; user: CutOffUser }> {
  const system = await authenticateHrms(request, ports.findSystemByName);
  if (!system) return { response: json({ error: "invalid_client" }, 401) };
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return { response: json({ error: "invalid-request" }, 400) };
  const user = await ports.findUser(system.id, parsed.data.reference, parsed.data.workEmail);
  return user ? { body: parsed.data, user } : { response: json({ error: "not-found" }, 404) };
}

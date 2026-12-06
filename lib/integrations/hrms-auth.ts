import { parseBasicCredentials } from "./basic";
import { hashToken, safeEqual } from "./tokens";

type FindSystem = (name: string) => Promise<{ id: string; backendSecretHash: string | null } | null>;

/** Only HRMS may call the Account request and access cut-off endpoints: it sends personal data and enumerates the access matrix. */
export async function authenticateHrms(request: Request, findSystemByName: FindSystem) {
  const credentials = parseBasicCredentials(request.headers.get("authorization"));
  if (credentials?.name !== "HRMS") return null;
  const system = await findSystemByName(credentials.name);
  return system?.backendSecretHash && safeEqual(hashToken(credentials.secret), system.backendSecretHash) ? system : null;
}

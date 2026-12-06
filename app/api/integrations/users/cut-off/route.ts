import { handleCutOff } from "@/lib/access-cutoff/endpoint";
import { cutOffPorts } from "@/lib/access-cutoff/ports.server";

export async function POST(request: Request): Promise<Response> {
  return handleCutOff(request, cutOffPorts);
}

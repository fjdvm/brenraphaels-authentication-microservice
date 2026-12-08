import { cutOffPorts } from "@/lib/access-cutoff/ports.server";
import { handleWithdraw } from "@/lib/access-cutoff/withdraw";

export async function POST(request: Request): Promise<Response> {
  return handleWithdraw(request, cutOffPorts);
}

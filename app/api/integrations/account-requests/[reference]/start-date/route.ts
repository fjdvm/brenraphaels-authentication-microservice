import { accountRequestPorts } from "@/lib/account-requests/ports.server";
import { handleStartDateChange } from "@/lib/account-requests/start-date";

export async function POST(request: Request, context: { params: Promise<{ reference: string }> }): Promise<Response> {
  const { reference } = await context.params;
  return handleStartDateChange(request, reference, accountRequestPorts);
}

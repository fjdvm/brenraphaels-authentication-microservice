import { prisma } from "@/lib/db/prisma";
import { prismaHandoffPorts } from "@/lib/integrations/prisma-ports.server";
import { handleStaffEmail } from "@/lib/integrations/staff-email";

export async function POST(request: Request): Promise<Response> {
  return handleStaffEmail(request, {
    findSystemByName: prismaHandoffPorts.findSystemByName,
    findUserByEmail: (email) => prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { isDeleted: true, cutOffAt: true } }),
  });
}

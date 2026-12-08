import { LOG_RETENTION_ROLES } from "@/lib/auth/role-authority";
import { prisma } from "@/lib/db/prisma";
import { handleRetentionRecipients } from "@/lib/integrations/retention-recipients";

export async function GET(request: Request): Promise<Response> {
  return handleRetentionRecipients(request, {
    secret: process.env.RETENTION_RECIPIENTS_SECRET ?? "",
    async listRecipients(now) {
      const users = await prisma.user.findMany({
        where: {
          isDeleted: false,
          role: { name: { in: [...LOG_RETENTION_ROLES] } },
          OR: [{ cutOffAt: null }, { cutOffAt: { gt: now } }],
        },
        select: { email: true, firstName: true, lastName: true, role: { select: { name: true } } },
        orderBy: { username: "asc" },
      });
      return users.map((user) => ({ email: user.email, name: `${user.firstName} ${user.lastName}`, role: user.role.name }));
    },
  });
}

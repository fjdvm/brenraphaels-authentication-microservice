import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { PORTAL_READS_TAG } from "@/lib/cache/portal-reads";

import { prisma } from "@/lib/db/prisma";

import { toCutOffView } from "@/lib/access-cutoff/display";
import type { ManagedUser, UserStatus } from "./user-directory";

function getUserStatus(user: {
  isDeleted: boolean;
  mustChangePassword: boolean;
}): UserStatus {
  if (user.isDeleted) {
    return "Deleted";
  }

  return user.mustChangePassword ? "Awaiting first login" : "Active";
}

/** Returns every User retained by the portal, including Deleted Users. */
export async function listUsers(): Promise<ManagedUser[]> {
  "use cache: remote";
  cacheLife({ stale: 0, revalidate: 150, expire: 180 });
  cacheTag(PORTAL_READS_TAG);

  const users = await prisma.user.findMany({
    select: {
      id: true,
      username: true,
      firstName: true,
      lastName: true,
      email: true,
      isDeleted: true,
      mustChangePassword: true,
      cutOffAt: true,
      cutOffReason: true,
      cutOffRequestedBy: true,
      cutOffSetAt: true,
      cutOffRemark: true,
      role: { select: { name: true, isAdministrator: true } },
    },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { username: "asc" }],
  });

  return users.map((user) => ({
    id: user.id,
    username: user.username,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    roleName: user.role.name,
    isAdministrator: user.role.isAdministrator,
    status: getUserStatus(user),
    mustChangePassword: user.mustChangePassword,
    cutOff: toCutOffView(user),
  }));
}

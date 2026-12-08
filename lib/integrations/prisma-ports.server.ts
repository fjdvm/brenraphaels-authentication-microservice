import "server-only";

import { isRefused } from "@/lib/access-cutoff/rule";
import { prisma } from "@/lib/db/prisma";

import { HRMS_HIRING_MODULES, LEGACY_HRMS_HIRING } from "./hrms-legacy-hiring";

import type { HandoffPorts } from "./handoff";
import type { SystemsPorts, ValidationPorts } from "./validation";

export const prismaHandoffPorts: HandoffPorts & ValidationPorts & SystemsPorts = {
  findSystemByName: (name) =>
    prisma.system.findUnique({
      where: { name },
      select: { id: true, name: true, callbackUrls: true, backendSecretHash: true },
    }),

  async isUserEligible(userId, now = new Date()) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { isDeleted: true, cutOffAt: true, mustChangePassword: true },
    });

    // A Disabled User is refused exactly like a Deleted one.
    return Boolean(user && !isRefused(user, now) && !user.mustChangePassword);
  },

  async hasActiveGrantInSystem(userId, systemId) {
    const grant = await prisma.accessGrant.findFirst({
      where: { userId, revokedAt: null, module: { systemId, retiredAt: null } },
      select: { id: true },
    });

    return grant !== null;
  },

  // Neon Auth keeps its sessions in this database. Reading the row directly is an
  // uncached source of truth: a signed-out or expired session has no live row, no
  // matter what session_data cookie any browser still holds.
  async isCentralSessionActive(neonSessionId, now) {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id::text AS id FROM neon_auth.session
      WHERE id::text = ${neonSessionId} AND "expiresAt" > ${now}
      LIMIT 1
    `;

    return rows.length > 0;
  },

  async saveCode(record) {
    await prisma.handoffCode.create({ data: record });
  },

  async consumeCode(codeHash, systemId, now) {
    // The conditional UPDATE is the single-use guarantee: the database lets exactly
    // one concurrent caller flip consumedAt from NULL.
    const claimed = await prisma.handoffCode.updateMany({
      where: { codeHash, systemId, consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });

    if (claimed.count !== 1) {
      return null;
    }

    return prisma.handoffCode.findUnique({
      where: { codeHash },
      select: {
        codeHash: true,
        systemId: true,
        userId: true,
        neonSessionId: true,
        redirectUri: true,
        state: true,
        codeChallenge: true,
        expiresAt: true,
      },
    });
  },

  async saveSession(record) {
    await prisma.integrationSession.create({ data: record });
  },

  findIntegrationSession: (handleHash) =>
    prisma.integrationSession.findUnique({
      where: { handleHash },
      select: {
        handleHash: true,
        systemId: true,
        userId: true,
        neonSessionId: true,
        expiresAt: true,
        revokedAt: true,
      },
    }),

  async listSystemNamesWithGrants(userId) {
    const systems = await prisma.system.findMany({
      where: { modules: { some: { retiredAt: null, accessGrants: { some: { userId, revokedAt: null } } } } },
      select: { name: true },
    });

    return systems.map((system) => system.name);
  },

  async hasActiveGrantInModule(userId, systemId, moduleName) {
    const grant = await prisma.accessGrant.findFirst({
      where: { userId, revokedAt: null, module: { systemId, name: moduleName, retiredAt: null } },
      select: { id: true },
    });
    // Before the cutover, existing unretired grants still authorize normally.
    if (grant !== null) return true;

    if (moduleName === LEGACY_HRMS_HIRING) {
      const system = await prisma.system.findUnique({ where: { id: systemId }, select: { name: true } });
      if (system?.name === "HRMS") {
        const grants = await Promise.all(HRMS_HIRING_MODULES.map((name) =>
          prisma.accessGrant.findFirst({
            where: { userId, revokedAt: null, module: { systemId, name, retiredAt: null } },
            select: { id: true },
          }),
        ));
        return grants.every((replacement) => replacement !== null);
      }
    }
    return false;
  },

  async findStaffProfile(userId) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        firstName: true,
        lastName: true,
        username: true,
        email: true,
        tourEligible: true,
        role: { select: { name: true } },
      },
    });

    return user
      ? {
          tourEligible: user.tourEligible,
          name: `${user.firstName} ${user.lastName}`,
          username: user.username,
          email: user.email,
          role: user.role.name,
        }
      : null;
  },

  now: () => new Date(),
};

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/username-sequence", () => ({ incrementUsernameSequence: async () => 1, usernameYear: () => 2026 }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/audit/audit-logs.server", () => ({ recordAuditEvent: async () => undefined }));
vi.mock("@/lib/auth/identity-provisioner", () => ({ createNeonAuthIdentityProvisioner: () => ({}) }));
vi.mock("@/lib/email/credentials-mailer", () => ({ createSmtpCredentialsMailer: () => ({}) }));
vi.mock("./management-module.server", () => ({ managementBlocked: async () => false }));

const { insertProvisionedUser } = await import("./user-provisioning.server");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === ".next" || name.startsWith(".")) return [];
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

describe("the tour-eligible mark (ticket #349)", () => {
  it("is set on every User the provisioning path creates, whether from an Account request or by hand", async () => {
    const created: { data: Record<string, unknown> }[] = [];
    const transaction = {
      user: { create: async (args: { data: Record<string, unknown> }) => { created.push(args); return { id: "u-1" }; } },
      accessGrant: { createMany: async () => ({ count: 0 }) },
      system: { findMany: async () => [] },
    };
    await insertProvisionedUser(transaction as never, { firstName: "Ada", lastName: "Okafor", email: "ada@example.com", roleId: "r1", neonAuthUserId: "n1", moduleIds: [], grantedBy: "admin" } as never);
    expect(created).toHaveLength(1);
    expect(created[0].data).toMatchObject({ tourEligible: true });
  });

  it("is written in exactly one place (creation): no update, restore, reactivate, disable or edit path touches it", () => {
    const files = walk(process.cwd()).filter((path) => /\.(ts|tsx|prisma|sql)$/.test(path) && !/\.test\.tsx?$/.test(path) && !path.includes("/reference/"));
    const mentions = files.filter((path) => /tourEligible|tour_eligible/.test(readFileSync(path, "utf8"))).map((path) => path.replace(`${process.cwd()}/`, "")).sort();
    expect(mentions).toEqual([
      "lib/admin/user-provisioning.server.ts",
      "lib/integrations/endpoints.ts",
      "lib/integrations/prisma-ports.server.ts",
      "lib/integrations/validation.ts",
      "prisma/migrations/20261207000000_user_tour_eligible/migration.sql",
      "prisma/schema.prisma",
    ]);
    const writes = readFileSync("lib/admin/user-provisioning.server.ts", "utf8").match(/tourEligible: true/g) ?? [];
    expect(writes).toHaveLength(1);
    expect(readFileSync("prisma/migrations/20261207000000_user_tour_eligible/migration.sql", "utf8")).toMatch(/DEFAULT false;/);
    expect(readFileSync("prisma/migrations/20261207000000_user_tour_eligible/migration.sql", "utf8")).not.toMatch(/\bUPDATE\b/i);
  });
});

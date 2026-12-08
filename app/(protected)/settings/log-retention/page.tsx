import { connection } from "next/server";

import { LogRetentionView } from "@/components/admin/log-retention-view";
import { retentionClient } from "@/lib/audit/log-retention.server";
import { canWrite } from "@/lib/auth/role-authority";
import { requireLogRetentionViewer } from "@/lib/auth/session";

/**
 * Settings → Audit log retention. Admin, CEO and VP download System Logs as JSON before they are deleted; only an
 * Admin deletes by hand. The Deletion notice emails link here with ?cycle=.
 */
export default async function LogRetentionPage({ searchParams }: { searchParams: Promise<{ cycle?: string }> }) {
  await connection();
  const user = await requireLogRetentionViewer();
  const { cycle } = await searchParams;

  const schedule = await retentionClient.schedule().catch((error) => {
    console.error("Failed to read the retention schedule", error);
    return null;
  });

  return (
    <main className="flex w-full flex-1 flex-col gap-5 px-6 py-7 md:px-8">
      <div className="flex flex-col gap-1 leading-[normal]">
        <h1 className="text-2xl font-semibold text-foreground">Audit log retention</h1>
        <p className="text-sm text-on-surface-variant">
          System logs are kept for one quarter and deleted a week after it ends, only once someone has downloaded them.
          Times are in Philippine time (UTC+8).
        </p>
      </div>
      <LogRetentionView canDelete={canWrite(user.roleName)} emailedCycle={cycle} schedule={schedule} />
    </main>
  );
}

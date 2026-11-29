import Link from "next/link";

import { ActivityTable } from "@/components/portal/activity-table";
import { EmptyState } from "@/components/ui/empty-state";
import { MY_LOGS_DESTINATION } from "@/lib/admin/navigation";
import type { AuditLogEntry } from "@/lib/audit/audit-logs";

/** How many of the Administrator's latest events the Access dashboard shows. */
export const RECENT_ACTIVITY_SHOWN = 5;

/**
 * Figma "Portal · Access": the signed-in Administrator's latest activity, with a link to their full
 * Activity log. Same card and Activity table as the Member home's Recent activity.
 */
export function RecentActivity({ entries, now }: { entries: AuditLogEntry[]; now: Date }) {
  return (
    <section
      aria-labelledby="admin-recent-activity-title"
      className="flex w-full flex-col gap-2.5 rounded-xl border border-panel-border bg-surface p-6 leading-[normal]"
    >
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-base font-semibold text-foreground" id="admin-recent-activity-title">
          Your recent activity
        </h2>
        <p className="text-xs whitespace-nowrap text-on-surface-variant">Only you and Admins can see this.</p>
        <Link
          className="rounded-sm text-[13px] font-semibold whitespace-nowrap text-identity outline-none focus-visible:ring-2 focus-visible:ring-ring"
          href={MY_LOGS_DESTINATION.href}
        >
          View all
        </Link>
      </div>
      {entries.length === 0 ? (
        <EmptyState bare compact title="No recent activity yet." />
      ) : (
        <ActivityTable columns="home" entries={entries.slice(0, RECENT_ACTIVITY_SHOWN)} now={now} />
      )}
    </section>
  );
}

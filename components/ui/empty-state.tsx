import { Inbox, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils/cn";

/**
 * What a list or table shows when it has no rows (the CREOMS Approvals look): icon, a short title and one helpful
 * line. `bare` drops the dashed card for use inside a panel that already has a border; `compact` fits a narrow space.
 */
export function EmptyState({
  title,
  description,
  action,
  icon: Icon = Inbox,
  bare = false,
  compact = false,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  icon?: LucideIcon;
  bare?: boolean;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-1.5 px-4 text-center leading-[normal]",
        compact ? "py-6" : "py-12",
        !bare && "rounded-xl border border-dashed border-panel-border bg-surface",
        className,
      )}
    >
      <Icon aria-hidden="true" className={cn("text-placeholder", compact ? "size-5" : "size-6")} />
      <p className={cn("font-medium text-foreground", compact ? "text-xs" : "text-sm")}>{title}</p>
      {description && <p className="text-xs text-on-surface-variant">{description}</p>}
      {action && <div className="mt-1 text-xs">{action}</div>}
    </div>
  );
}

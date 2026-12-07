import { Badge } from "@/components/ui/badge";
import { describeCutOff, type CutOffView } from "@/lib/access-cutoff/display";

/**
 * Figma "Portal UI/UX" User management and detail: the Deactivated state with its reason, and the "Access ends" line in Manila time
 * while a cut-off is still ahead. The row already shows the Deactivated status badge, so it passes `showBadge={false}`; the detail
 * dialog shows it here. Shows nothing for a User with no cut-off. `now` is passed in so a screen reads the clock once.
 */
export function AccessCutOffStatus({ cutOff, now, showBadge = true }: { cutOff: CutOffView | null | undefined; now: Date; showBadge?: boolean }) {
  const display = describeCutOff(cutOff, now);

  if (!display) return null;

  return (
    <div className="flex flex-col items-start gap-1">
      {display.state === "disabled" ? (
        <>
          {showBadge ? (
            <Badge className="whitespace-nowrap" variant="warning">
              Deactivated
            </Badge>
          ) : null}
          <p className="text-xs text-on-surface-variant">{display.reason}</p>
        </>
      ) : null}
      {display.accessEnds ? <p className="text-xs text-on-surface-variant">{display.accessEnds}</p> : null}
    </div>
  );
}

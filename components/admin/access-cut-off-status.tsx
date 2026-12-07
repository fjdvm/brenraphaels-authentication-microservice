import { Badge } from "@/components/ui/badge";
import { describeCutOff, type CutOffView } from "@/lib/access-cutoff/display";

/**
 * Figma "Portal UI/UX" User management and detail: the Disabled badge with its reason, and the "Access ends" line in Manila time while
 * the cut-off is still ahead. Shows nothing for a User with no cut-off. `now` is passed in so a screen reads the clock once.
 */
export function AccessCutOffStatus({ cutOff, now }: { cutOff: CutOffView | null | undefined; now: Date }) {
  const display = describeCutOff(cutOff, now);

  if (!display) return null;

  return (
    <div className="flex flex-col items-start gap-1">
      {display.state === "disabled" ? (
        <Badge className="whitespace-nowrap" variant="danger">
          Disabled · {display.reason}
        </Badge>
      ) : null}
      {display.accessEnds ? <p className="text-xs text-on-surface-variant">{display.accessEnds}</p> : null}
    </div>
  );
}

"use client";

import { ShieldCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { formatCutOffDay, type CutOffView } from "@/lib/access-cutoff/display";
import type { LifecycleFormState } from "@/lib/admin/user-lifecycle-state";

type Props = {
  userId: string;
  username: string;
  name: string;
  cutOff: CutOffView;
  /** Called when the Administrator confirms; the server re-checks that they may. */
  action: (userId: string) => Promise<LifecycleFormState>;
};

function Detail({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex flex-col gap-0.5 text-sm leading-[normal]">
      <p className="text-xs text-on-surface-variant">{label}</p>
      <p className="text-foreground">{children}</p>
    </div>
  );
}

/** Figma "Portal · Reactivate access dialog": who deactivated, when, why and the remark, then Reactivate. Full access only; the caller leaves it out for a CEO. */
export function ReactivateButton({ userId, username, name, cutOff, action }: Props) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTrackedTransition();
  const when = cutOff.setAt ? ` on ${formatCutOffDay(new Date(cutOff.setAt))}` : "";

  function reactivate() {
    startTransition(async () => {
      let outcome: LifecycleFormState;
      try {
        outcome = await action(userId);
      } catch {
        outcome = { error: "Something went wrong. Nothing was changed; try again shortly." };
      }
      if (outcome.error) {
        toast.error(`Could not reactivate ${username}: ${outcome.error}`);
        return;
      }
      setOpen(false);
      toast.success(`${username} can sign in again.`);
    });
  }

  return (
    <Dialog onOpenChange={(next) => (isPending ? undefined : setOpen(next))} open={open}>
      <Button aria-label={`Reactivate ${username}`} onClick={() => setOpen(true)} size="row" type="button" variant="row-action">
        <ShieldCheck aria-hidden="true" />
        Reactivate
      </Button>

      <DialogContent className="max-w-115">
        <DialogHeader
          description={`${username} will be able to sign in again with their current password and Module access.`}
          icon={<TriangleAlert aria-hidden="true" />}
          title={`Reactivate ${name}?`}
          tone="danger"
        />
        <DialogBody className="flex flex-col gap-3">
          {cutOff.by ? <Detail label="Deactivated by">{`${cutOff.by}${when}`}</Detail> : null}
          <Detail label="Reason">{cutOff.reason}</Detail>
          {cutOff.remark ? <Detail label="Remark">{cutOff.remark}</Detail> : null}
          <p className="rounded-lg bg-callout p-3 text-[13px] leading-[normal] text-callout-foreground">Any scheduled cut-off is cancelled.</p>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button disabled={isPending} size="cta" type="button" variant="row-action">
              Cancel
            </Button>
          </DialogClose>
          <Button disabled={isPending} onClick={reactivate} size="cta" type="button">
            {isPending ? <Spinner /> : null}
            Reactivate access
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

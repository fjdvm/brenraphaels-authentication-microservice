"use client";

import { ShieldCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import type { LifecycleFormState } from "@/lib/admin/user-lifecycle-state";

type Props = {
  userId: string;
  username: string;
  name: string;
  /** Disabled now, or still scheduled; the wording follows. */
  disabled: boolean;
  /** Called when the Administrator confirms; the server re-checks that they may. */
  action: (userId: string) => Promise<LifecycleFormState>;
};

/** Lift a disable or a scheduled cut-off by hand. Full access only: the caller leaves this out for a CEO, and the server refuses them anyway. */
export function LiftDisableButton({ userId, username, name, disabled, action }: Props) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTrackedTransition();

  function lift() {
    startTransition(async () => {
      let outcome: LifecycleFormState;
      try {
        outcome = await action(userId);
      } catch {
        outcome = { error: "Something went wrong. Nothing was changed; try again shortly." };
      }
      if (outcome.error) {
        toast.error(`Could not lift the disable for ${username}: ${outcome.error}`);
        return;
      }
      setOpen(false);
      toast.success(`${username} can sign in again.`);
    });
  }

  return (
    <Dialog onOpenChange={(next) => (isPending ? undefined : setOpen(next))} open={open}>
      <Button aria-label={`Lift disable for ${username}`} onClick={() => setOpen(true)} size="row" type="button" variant="row-action">
        <ShieldCheck aria-hidden="true" />
        Lift disable
      </Button>

      <DialogContent className="max-w-115">
        <DialogHeader
          description={
            disabled
              ? `${username} cannot sign in right now. Lifting the disable lets them sign in again with their existing password and access.`
              : `${username} still has access until the scheduled cut-off. Lifting it cancels the cut-off.`
          }
          icon={<TriangleAlert aria-hidden="true" />}
          title={`Lift disable for ${name}?`}
          tone="danger"
        />
        <DialogBody>
          <p className="text-sm text-on-surface-variant">This is recorded in the logs with your name. HRMS is not told.</p>
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button disabled={isPending} size="cta" type="button" variant="row-action">
              Cancel
            </Button>
          </DialogClose>
          <Button disabled={isPending} onClick={lift} size="cta" type="button" variant="danger">
            {isPending ? <Spinner /> : null}
            Lift disable
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

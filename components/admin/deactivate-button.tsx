"use client";

import { ShieldOff, TriangleAlert } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { useTrackedTransition } from "@/hooks/use-loading-bar";
import { MANUAL_CUTOFF_REASONS } from "@/lib/access-cutoff/rule";
import type { LifecycleFormState } from "@/lib/admin/user-lifecycle-state";
import { parseDeactivation, REMARK_MAX_LENGTH, type DeactivationInput } from "@/lib/validations/cutoff";

type Props = {
  userId: string;
  username: string;
  name: string;
  /** Called when the Administrator confirms; the server checks everything again and decides. */
  action: (userId: string, input: DeactivationInput) => Promise<LifecycleFormState>;
};

const control = "w-full rounded-lg border border-input bg-surface px-3 py-2 text-sm leading-[normal] text-foreground outline-none placeholder:text-placeholder focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50";

/** Figma "Portal · Deactivate access dialog": a reason, a required remark and when to cut off, now or at a Manila date and time. Full access only. */
export function DeactivateButton({ userId, username, name, action }: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(MANUAL_CUTOFF_REASONS[0]);
  const [remark, setRemark] = useState("");
  const [later, setLater] = useState(false);
  const [moment, setMoment] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTrackedTransition();
  const ids = useId();

  function reset(next: boolean) {
    if (isPending) return;
    setOpen(next);
    if (!next) {
      setReason(MANUAL_CUTOFF_REASONS[0]);
      setRemark("");
      setLater(false);
      setMoment("");
      setError(null);
    }
  }

  function deactivate() {
    const input = { reason, remark, when: later ? moment : "now" };
    const checked = parseDeactivation(input, new Date());
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setError(null);

    startTransition(async () => {
      let outcome: LifecycleFormState;
      try {
        outcome = await action(userId, input);
      } catch {
        outcome = { error: "Something went wrong. Nothing was changed; try again shortly." };
      }
      if (outcome.error) {
        setError(outcome.error);
        return;
      }
      reset(false);
      toast.success(later ? `${username} will be deactivated at the chosen time.` : `${username} is deactivated.`);
    });
  }

  return (
    <Dialog onOpenChange={reset} open={open}>
      <Button aria-label={`Deactivate ${username}`} onClick={() => setOpen(true)} size="row" type="button" variant="row-action">
        <ShieldOff aria-hidden="true" />
        Deactivate
      </Button>

      <DialogContent className="max-w-115">
        <DialogHeader
          description={`${username} will not be able to sign in after the cut-off. Their account, password and Module access are kept, and you can reactivate them.`}
          icon={<TriangleAlert aria-hidden="true" />}
          title={`Deactivate ${name}?`}
          tone="danger"
        />
        <DialogBody className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-field-label" htmlFor={`${ids}-reason`}>Reason</label>
            <select className={control} id={`${ids}-reason`} onChange={(event) => setReason(event.target.value)} value={reason}>
              {MANUAL_CUTOFF_REASONS.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[13px] font-medium text-field-label" htmlFor={`${ids}-remark`}>Remark (required)</label>
            <textarea
              className={`${control} h-20 resize-none`}
              id={`${ids}-remark`}
              maxLength={REMARK_MAX_LENGTH}
              onChange={(event) => setRemark(event.target.value)}
              placeholder="Why is this account being deactivated?"
              value={remark}
            />
            <p className="self-end text-xs text-on-surface-variant">{remark.length} / {REMARK_MAX_LENGTH}</p>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[13px] font-medium text-field-label">Cut off access</legend>
            <label className="flex items-center gap-2.5 text-sm text-foreground">
              <input checked={!later} name={`${ids}-when`} onChange={() => setLater(false)} type="radio" />
              Now, sign them out of every system
            </label>
            <label className="flex items-center gap-2.5 text-sm text-foreground">
              <input checked={later} name={`${ids}-when`} onChange={() => setLater(true)} type="radio" />
              On a date and time (Manila time)
            </label>
            <input aria-label="Cut-off date and time (Manila time)" className={control} disabled={!later} onChange={(event) => setMoment(event.target.value)} type="datetime-local" value={moment} />
          </fieldset>

          <p className="rounded-lg bg-callout p-3 text-[13px] leading-[normal] text-callout-foreground">The last Administrator cannot be deactivated.</p>
          {error ? <p className="text-xs text-danger-text" role="alert">{error}</p> : null}
        </DialogBody>
        <DialogFooter>
          <DialogClose asChild>
            <Button disabled={isPending} size="cta" type="button" variant="row-action">
              Cancel
            </Button>
          </DialogClose>
          <Button disabled={isPending} onClick={deactivate} size="cta" type="button">
            {isPending ? <Spinner /> : null}
            Deactivate access
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

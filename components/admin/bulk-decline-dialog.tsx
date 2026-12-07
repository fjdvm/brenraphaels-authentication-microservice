"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { FigmaIcon } from "@/components/ui/figma-icon";
import { bulkDeclineRequestsAction } from "@/actions/account-requests-bulk";
import { DECLINE_REASONS } from "@/lib/account-requests/decline-reasons";
import type { DeclineRow } from "@/lib/account-requests/bulk-decline";
import type { AccountRequestRow } from "@/lib/admin/account-requests";
import { useReportLoading } from "@/hooks/use-loading-bar";
import { cn } from "@/lib/utils/cn";
import { BulkResultList } from "./bulk-result-list";

type Props = {
  requests: AccountRequestRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with every row once the action answered, so the list can refresh and keep the skipped rows selected. */
  onDone: (rows: DeclineRow[]) => void;
};

const field = "w-full rounded-lg border border-panel-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

/** One reason and an optional message for every selected request, then the result of each. */
export function BulkDeclineDialog({ requests, open, onOpenChange, onDone }: Props) {
  const [reason, setReason] = useState<string>(DECLINE_REASONS[0]);
  const [message, setMessage] = useState("");
  const [rows, setRows] = useState<DeclineRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useReportLoading(busy);

  async function decline() {
    setBusy(true);
    setError(null);
    const note = message.trim();
    try {
      const result = await bulkDeclineRequestsAction(requests.map((request) => request.id), note ? { reason, message: note } : { reason });
      if (!result.ok) setError(result.error);
      else { setRows(result.rows); onDone(result.rows); }
    } catch { setError("The requests could not be declined. Try again."); } finally { setBusy(false); }
  }
  const close = (next: boolean) => { if (!next) { setRows(null); setError(null); setMessage(""); } onOpenChange(next); };
  const declined = rows?.filter((row) => row.outcome === "declined").length ?? 0;
  const count = `${requests.length} request${requests.length === 1 ? "" : "s"}`;

  return (
    <Dialog onOpenChange={close} open={open}>
      <DialogContent className="max-w-150">
        {rows ? (
          <>
            <DialogHeader description={`${declined} declined, ${rows.length - declined} skipped. Skipped requests stay selected.`} title="Bulk decline result" />
            <DialogBody><BulkResultList rows={rows} /></DialogBody>
            <DialogFooter><DialogClose asChild><Button type="button" variant="identity">Done</Button></DialogClose></DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader description="Each requester is told the reason so they can send a new request if needed." title={`Decline ${count}?`} />
            <DialogBody className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-foreground">
                Reason
                <span className="relative">
                  <select className={cn(field, "appearance-none pr-9")} onChange={(event) => setReason(event.target.value)} value={reason}>
                    {DECLINE_REASONS.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
                  </select>
                  <FigmaIcon className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2" name="chevron-down" />
                </span>
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-medium text-foreground">
                Message to requesters (optional)
                <textarea className={cn(field, "min-h-20 resize-none font-normal")} maxLength={5000} onChange={(event) => setMessage(event.target.value)} value={message} />
              </label>
              {error ? <p className="text-sm text-badge-danger-foreground" role="alert">{error}</p> : null}
            </DialogBody>
            <DialogFooter>
              <DialogClose asChild><Button disabled={busy} type="button" variant="outline">Cancel</Button></DialogClose>
              <Button disabled={busy} onClick={() => { void decline(); }} type="button" variant="danger">{busy ? "Declining…" : `Decline ${count}`}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

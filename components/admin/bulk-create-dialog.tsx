"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { bulkCreateRequestsAction } from "@/actions/account-requests-bulk";
import type { BulkOutcome } from "@/lib/account-requests/bulk";
import type { AccountRequestRow } from "@/lib/admin/account-requests";
import { useReportLoading } from "@/hooks/use-loading-bar";
import { uiLabel } from "@/lib/utils/ui-label";

type Props = {
  /** The selected requests, in the order the list shows them. */
  requests: AccountRequestRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with every row once the action answered, so the list can refresh and keep the skipped rows selected. */
  onDone: (rows: BulkOutcome[]) => void;
};

/** Confirm (people, Roles, emails) and then the result (Created or Skipped with a reason) of a bulk create. */
export function BulkCreateDialog({ requests, open, onOpenChange, onDone }: Props) {
  const [rows, setRows] = useState<BulkOutcome[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useReportLoading(busy);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const result = await bulkCreateRequestsAction(requests.map((request) => request.id));
      if (!result.ok) setError(result.error);
      else { setRows(result.rows); onDone(result.rows); }
    } catch { setError("The accounts could not be created. Try again."); } finally { setBusy(false); }
  }
  const close = (next: boolean) => { if (!next) { setRows(null); setError(null); } onOpenChange(next); };
  const created = rows?.filter((row) => row.outcome === "created").length ?? 0;

  return (
    <Dialog onOpenChange={close} open={open}>
      <DialogContent className="max-w-180">
        {rows ? (
          <>
            <DialogHeader description={`${created} created, ${rows.length - created} skipped. Skipped requests stay selected.`} title="Bulk create result" />
            <DialogBody>
              <ul className="flex flex-col divide-y divide-table-divider text-sm">
                {rows.map((row) => (
                  <li className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5" key={row.id}>
                    <span className="font-semibold text-foreground">{row.personName}</span>
                    <span className="text-xs text-on-surface-variant">{row.reference}</span>
                    <span className={row.outcome === "created" ? "ml-auto text-badge-success-foreground" : "ml-auto text-badge-warning-foreground"}>
                      {row.outcome === "created" ? `Created · ${row.username}` : `Skipped · ${row.reason}`}
                    </span>
                    {row.outcome === "skipped" && row.message ? <span className="basis-full text-xs text-on-surface-variant">{row.message}</span> : null}
                  </li>
                ))}
              </ul>
            </DialogBody>
            <DialogFooter><DialogClose asChild><Button type="button" variant="identity">Done</Button></DialogClose></DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader description="Each account gets the Role and Modules HR requested, and the login details go to the work and personal emails." title={`Create ${requests.length} account${requests.length === 1 ? "" : "s"}?`} />
            <DialogBody>
              <ul className="flex flex-col divide-y divide-table-divider text-sm">
                {requests.map((request) => (
                  <li className="flex flex-col gap-0.5 py-2.5" key={request.id}>
                    <span className="font-semibold text-foreground">{request.personName} <span className="font-normal text-on-surface-variant">· {uiLabel(request.roleName)}</span></span>
                    <span className="text-xs text-on-surface-variant">{request.workEmail}</span>
                  </li>
                ))}
              </ul>
              {error ? <p className="pt-3 text-sm text-badge-danger-foreground" role="alert">{error}</p> : null}
            </DialogBody>
            <DialogFooter>
              <DialogClose asChild><Button disabled={busy} type="button" variant="outline">Cancel</Button></DialogClose>
              <Button disabled={busy} onClick={() => { void create(); }} type="button" variant="identity">{busy ? "Creating…" : `Create ${requests.length} account${requests.length === 1 ? "" : "s"}`}</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

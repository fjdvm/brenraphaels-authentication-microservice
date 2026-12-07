"use client";

import { Button } from "@/components/ui/button";
import { BULK_LIMIT_MESSAGE } from "@/lib/account-requests/bulk";
import { overLimit } from "@/lib/account-requests/selection";
import { uiLabel } from "@/lib/utils/ui-label";

type Props = {
  selected: ReadonlySet<string>;
  /** The Role names of the selected requests, so the Administrator sees what they are about to create. */
  roleNames: string[];
  busy: boolean;
  onCreate: () => void;
  onDecline: () => void;
  onClear: () => void;
};

/** Replaces the filter row while requests are selected: "N selected", the Roles, Create accounts, Decline, Clear. */
export function AccountRequestSelectionBar({ selected, roleNames, busy, onCreate, onDecline, onClear }: Props) {
  const tooMany = overLimit(selected);
  const roles = [...new Set(roleNames)].map(uiLabel).join(", ");
  return (
    <div aria-label="Selected requests" className="flex flex-wrap items-center gap-3 rounded-lg border border-panel-border bg-identity-soft px-4 py-2.5 text-sm" role="group">
      <span className="font-semibold text-foreground">{selected.size} selected</span>
      {roles ? <span className="text-on-surface-variant">{roles}</span> : null}
      {tooMany ? <span className="text-badge-danger-foreground" role="alert">{BULK_LIMIT_MESSAGE}</span> : null}
      <span className="ml-auto flex items-center gap-2">
        <Button disabled={busy || tooMany} onClick={onCreate} size="row" type="button" variant="identity">Create accounts</Button>
        <Button disabled={busy || tooMany} onClick={onDecline} size="row" type="button" variant="row-danger">Decline</Button>
        <Button disabled={busy} onClick={onClear} size="row" type="button" variant="outline">Clear</Button>
      </span>
    </div>
  );
}

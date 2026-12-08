"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { deleteLogsAction, previewLogDeletionAction } from "@/actions/log-retention";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { useReportLoading } from "@/hooks/use-loading-bar";
import { lastCoveredDay, RETENTION_PRESETS, type RetentionPreset, type RetentionSchedule } from "@/lib/audit/log-retention";
import { downloadRetentionArchive, type ArchiveDownload } from "@/lib/audit/log-retention-download";
import type { DeletionOutcome, DeletionPreview } from "@/lib/audit/log-retention-delete";
import { cn } from "@/lib/utils/cn";

const panel = "flex flex-col gap-3 rounded-xl border border-panel-border bg-surface p-5 leading-[normal]";
const field = "rounded-lg border border-input bg-surface px-3 py-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring";

const dayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", month: "long", day: "numeric", year: "numeric" });
const momentFormat = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
/** "December 31, 2026" for a YYYY-MM-DD Philippine day. */
const longDay = (day: string) => dayFormat.format(new Date(`${day}T12:00:00+08:00`));
/** The Philippine calendar day of an instant: "January 8, 2027". */
const phtDay = (instant: string) => dayFormat.format(new Date(instant));
const count = (n: number) => `${n.toLocaleString("en-US")} event${n === 1 ? "" : "s"}`;

type Props = {
  /** Null when the audit-logs service could not be read. */
  schedule: RetentionSchedule | null;
  /** Admin only: deleting is a write. CEO and VP download only. */
  canDelete: boolean;
  /** The cycle named in the email link (?cycle=), shown as the one to download. */
  emailedCycle?: string;
  download?: (before: string) => Promise<ArchiveDownload>;
  previewAction?: (months: RetentionPreset) => Promise<DeletionPreview>;
  deleteAction?: (input: { before: string; archiveId: string; months: RetentionPreset }) => Promise<DeletionOutcome>;
};

/** Settings → Audit log retention: the next automatic deletion with its download, Delete logs for Admins, and the history. */
export function LogRetentionView({
  schedule,
  canDelete,
  emailedCycle,
  download = downloadRetentionArchive,
  previewAction = previewLogDeletionAction,
  deleteAction = deleteLogsAction,
}: Props) {
  if (!schedule) {
    return (
      <p className={cn(panel, "text-sm text-danger-text")} role="alert">
        Couldn&apos;t load the retention schedule. Try again.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <NextDeletion download={download} emailed={emailedCycle === schedule.cycle.label} schedule={schedule} />
      {canDelete ? <DeleteLogs download={download} preview={previewAction} remove={deleteAction} /> : null}
      <History entries={schedule.history} />
    </div>
  );
}

function NextDeletion({ schedule, emailed, download }: { schedule: RetentionSchedule; emailed: boolean; download: NonNullable<Props["download"]> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useReportLoading(busy);
  const { cycle } = schedule;
  const upTo = longDay(lastCoveredDay(cycle.end));
  const deletionDay = phtDay(cycle.deletionAt);

  async function save() {
    setBusy(true);
    setFailed(false);
    const result = await download(cycle.end);
    setBusy(false);
    if (result.status === "ok") router.refresh();
    else setFailed(true);
  }

  const status =
    cycle.status === "waiting_for_download"
      ? `Deletion was due on ${deletionDay} and is waiting: nobody has downloaded these logs yet. Reminders go out every 3 days until someone does.`
      : cycle.status === "due"
        ? "Downloaded. These logs are deleted on the next daily run."
        : cycle.archived
          ? `Downloaded. These logs are deleted on ${deletionDay}.`
          : `These logs are deleted on ${deletionDay}, once an Admin, the CEO or a VP has downloaded them.`;

  return (
    <section aria-labelledby="next-deletion-title" className={cn(panel, emailed && "border-identity")}>
      <div className="flex flex-col gap-1">
        <h2 className="text-[15px] font-semibold text-foreground" id="next-deletion-title">
          Next automatic deletion
        </h2>
        <p className="text-sm text-on-surface-variant">
          System logs up to {upTo}: {count(cycle.eventCount)}.
        </p>
      </div>
      <p className={cn("text-sm", cycle.status === "waiting_for_download" ? "text-danger-text" : "text-foreground")} role="status">
        {status}
      </p>
      {cycle.downloadable ? (
        <Button className="self-start" disabled={busy || cycle.eventCount === 0} onClick={() => void save()} type="button" variant="identity">
          {busy ? "Downloading…" : "Download JSON"}
        </Button>
      ) : (
        <p className="text-sm text-on-surface-variant">You can download these logs from {phtDay(cycle.end)}, when the quarter has ended.</p>
      )}
      {failed ? (
        <p className="text-sm text-danger-text" role="alert">
          Couldn&apos;t download the logs. Try again.
        </p>
      ) : null}
    </section>
  );
}

type Step =
  | { kind: "closed" }
  | { kind: "loading" }
  | { kind: "save"; before: string; eventCount: number; archiveId: string | null; busy: boolean; error: string | null }
  | { kind: "done"; deletedCount: number }
  | { kind: "error"; message: string };

function DeleteLogs({ download, preview, remove }: { download: NonNullable<Props["download"]>; preview: NonNullable<Props["previewAction"]>; remove: NonNullable<Props["deleteAction"]> }) {
  const router = useRouter();
  const [months, setMonths] = useState<RetentionPreset>(3);
  const [step, setStep] = useState<Step>({ kind: "closed" });
  useReportLoading(step.kind === "loading" || (step.kind === "save" && step.busy));

  async function start() {
    setStep({ kind: "loading" });
    const result = await preview(months).catch((): DeletionPreview => ({ status: "error", message: "System logs couldn't be reached. Try again." }));
    setStep(result.status === "ok" ? { kind: "save", before: result.before, eventCount: result.eventCount, archiveId: null, busy: false, error: null } : { kind: "error", message: result.message });
  }

  async function save() {
    if (step.kind !== "save") return;
    setStep({ ...step, busy: true, error: null });
    const result = await download(step.before);
    setStep({ ...step, busy: false, archiveId: result.status === "ok" ? result.archiveId : null, error: result.status === "ok" ? null : "Couldn't download the logs. Try again." });
  }

  async function confirm() {
    if (step.kind !== "save" || !step.archiveId) return;
    setStep({ ...step, busy: true, error: null });
    const result = await remove({ before: step.before, archiveId: step.archiveId, months }).catch((): DeletionOutcome => ({ status: "error", message: "System logs couldn't be reached. Try again." }));
    if (result.status === "deleted") {
      setStep({ kind: "done", deletedCount: result.deletedCount });
      router.refresh();
    } else {
      setStep({ ...step, busy: false, error: result.message });
    }
  }

  const open = step.kind !== "closed";

  return (
    <section aria-labelledby="delete-logs-title" className={panel}>
      <div className="flex flex-col gap-1">
        <h2 className="text-[15px] font-semibold text-foreground" id="delete-logs-title">
          Delete logs
        </h2>
        <p className="text-sm text-on-surface-variant">Delete System logs older than a period. You save them as JSON first.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-foreground">
          Older than
          <select
            aria-label="Older than"
            className={field}
            onChange={(event) => setMonths(Number(event.target.value) as RetentionPreset)}
            value={months}
          >
            {RETENTION_PRESETS.map((n) => (
              <option key={n} value={n}>
                {n} month{n === 1 ? "" : "s"}
              </option>
            ))}
          </select>
        </label>
        <Button disabled={open} onClick={() => void start()} type="button" variant="danger">
          Delete
        </Button>
      </div>

      <Dialog onOpenChange={(next) => (next ? undefined : setStep({ kind: "closed" }))} open={open}>
        <DialogContent className="max-w-130">
          {step.kind === "loading" ? (
            // Opens at once in its final shape; only the count is still arriving.
            <>
              <DialogHeader
                description={
                  <>
                    <span aria-hidden="true" className="mt-1 block h-4 w-72 max-w-full animate-pulse rounded-md bg-accent" data-slot="skeleton" />
                    <span className="sr-only">Counting the logs…</span>
                  </>
                }
                title="Save these logs first"
              />
              <DialogBody className="flex flex-col gap-3">
                <Button className="self-start" disabled type="button" variant="outline">
                  Download JSON
                </Button>
              </DialogBody>
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline">Cancel</Button>
                </DialogClose>
                <Button disabled type="button" variant="danger">
                  <span aria-hidden="true" className="block h-4 w-24 animate-pulse rounded-md bg-destructive-foreground/40" />
                  <span className="sr-only">Delete</span>
                </Button>
              </DialogFooter>
            </>
          ) : step.kind === "error" ? (
            <>
              <DialogHeader description={step.message} title="Delete logs" />
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="outline">Close</Button>
                </DialogClose>
              </DialogFooter>
            </>
          ) : step.kind === "done" ? (
            <>
              <DialogHeader description={`${count(step.deletedCount)} deleted.`} title="Logs deleted" />
              <DialogFooter>
                <DialogClose asChild>
                  <Button type="button" variant="identity">Done</Button>
                </DialogClose>
              </DialogFooter>
            </>
          ) : step.kind === "save" ? (
            <>
              <DialogHeader
                description={`${count(step.eventCount)} up to ${longDay(lastCoveredDay(step.before))} will be deleted. Deleted logs can't be recovered.`}
                title="Save these logs first"
              />
              <DialogBody className="flex flex-col gap-3">
                <Button
                  className="self-start"
                  disabled={step.busy || step.eventCount === 0}
                  onClick={() => void save()}
                  type="button"
                  variant="outline"
                >
                  {step.archiveId ? "Downloaded" : "Download JSON"}
                </Button>
                {step.error ? (
                  <p className="text-sm text-danger-text" role="alert">
                    {step.error}
                  </p>
                ) : null}
              </DialogBody>
              <DialogFooter>
                <DialogClose asChild>
                  <Button disabled={step.busy} type="button" variant="outline">Cancel</Button>
                </DialogClose>
                <Button
                  disabled={step.busy || !step.archiveId}
                  onClick={() => void confirm()}
                  title={step.archiveId ? undefined : "Download the logs first"}
                  type="button"
                  variant="danger"
                >
                  Delete {count(step.eventCount)}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

const HISTORY_LABEL: Record<RetentionSchedule["history"][number]["action"], string> = {
  "audit_log.purged": "Deleted",
  "audit_log.deletion_notice_sent": "Emailed",
  "audit_log.exported": "Downloaded",
};

function History({ entries }: { entries: RetentionSchedule["history"] }) {
  return (
    <section aria-labelledby="retention-history-title" className={panel}>
      <h2 className="text-[15px] font-semibold text-foreground" id="retention-history-title">
        History
      </h2>
      {entries.length === 0 ? (
        <p className="text-sm text-on-surface-variant">No downloads or deletions yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-table-divider text-sm">
          {entries.map((entry) => (
            <li className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4" key={`${entry.occurredAt}-${entry.action}`}>
              <span className="w-44 shrink-0 text-on-surface-variant">{momentFormat.format(new Date(entry.occurredAt))}</span>
              <span className="w-24 shrink-0 font-medium text-foreground">
                {HISTORY_LABEL[entry.action]}
                {entry.outcome === "failure" ? " (failed)" : ""}
              </span>
              <span className="min-w-0 text-foreground">{entry.description}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

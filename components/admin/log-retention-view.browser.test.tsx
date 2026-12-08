// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RetentionSchedule } from "@/lib/audit/log-retention";

import { LogRetentionView } from "./log-retention-view";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/actions/log-retention", () => ({ previewLogDeletionAction: vi.fn(), deleteLogsAction: vi.fn() }));

const schedule = (cycle: Partial<RetentionSchedule["cycle"]> = {}): RetentionSchedule => ({
  cycle: {
    label: "2026-Q4", end: "2026-12-31T16:00:00.000Z", deletionAt: "2027-01-07T16:00:00.000Z", eventCount: 1200,
    status: "scheduled", downloadable: true, archived: false, deletedAt: null, ...cycle,
  },
  latestArchive: null,
  history: [{ occurredAt: "2027-01-01T01:00:00.000Z", action: "audit_log.deletion_notice_sent", outcome: "success", actor: "Audit log retention", description: "Emailed 3 recipients." }],
});
const archiveId = "11111111-1111-1111-1111-111111111111";

afterEach(() => {
  cleanup();
  refresh.mockReset();
});

describe("LogRetentionView", () => {
  it("shows the next deletion, downloads it, and offers no Delete logs to a CEO or VP", async () => {
    const download = vi.fn(async () => ({ status: "ok" as const, archiveId }));
    const user = userEvent.setup();
    render(<LogRetentionView canDelete={false} download={download} schedule={schedule()} />);

    expect(screen.getByText("System logs up to December 31, 2026: 1,200 events.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("These logs are deleted on January 8, 2027, once an Admin, the CEO or a VP has downloaded them.");
    expect(screen.queryByRole("heading", { name: "Delete logs" })).toBeNull();
    expect(within(screen.getByRole("region", { name: "History" })).getByText("Emailed 3 recipients.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Download JSON" }));
    expect(download).toHaveBeenCalledWith("2026-12-31T16:00:00.000Z");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("says a deletion is waiting for a download, and when a quarter can't be downloaded yet", () => {
    const waiting = render(<LogRetentionView canDelete={false} schedule={schedule({ status: "waiting_for_download" })} />);
    expect(screen.getByRole("status").textContent).toContain("Deletion was due on January 8, 2027 and is waiting");
    waiting.unmount();

    render(<LogRetentionView canDelete={false} schedule={schedule({ downloadable: false })} />);
    expect(screen.queryByRole("button", { name: "Download JSON" })).toBeNull();
    expect(screen.getByText("You can download these logs from January 1, 2027, when the quarter has ended.")).toBeTruthy();
  });

  it("makes an Admin save the logs before Delete is enabled, then deletes with that download", async () => {
    const download = vi.fn(async () => ({ status: "ok" as const, archiveId }));
    const previewAction = vi.fn(async () => ({ status: "ok" as const, before: "2026-06-07T16:00:00.000Z", eventCount: 40 }));
    const deleteAction = vi.fn(async () => ({ status: "deleted" as const, deletedCount: 40 }));
    const user = userEvent.setup();
    render(<LogRetentionView canDelete deleteAction={deleteAction} download={download} previewAction={previewAction} schedule={schedule()} />);

    await user.selectOptions(screen.getByRole("combobox", { name: "Older than" }), "6");
    await user.click(screen.getByRole("button", { name: "Delete" }));

    const dialog = await screen.findByRole("dialog");
    expect(previewAction).toHaveBeenCalledWith(6);
    expect(within(dialog).getByText("Save these logs first")).toBeTruthy();
    expect(within(dialog).getByText(/40 events up to June 7, 2026 will be deleted/)).toBeTruthy();
    const remove = within(dialog).getByRole("button", { name: "Delete 40 events" }) as HTMLButtonElement;
    expect(remove.disabled).toBe(true);

    await user.click(within(dialog).getByRole("button", { name: "Download JSON" }));
    expect(download).toHaveBeenCalledWith("2026-06-07T16:00:00.000Z");
    await waitFor(() => expect(remove.disabled).toBe(false));

    await user.click(remove);
    expect(deleteAction).toHaveBeenCalledWith({ before: "2026-06-07T16:00:00.000Z", archiveId, months: 6 });
    expect(await screen.findByText("40 events deleted.")).toBeTruthy();
  });

  it("keeps Delete disabled when the download fails", async () => {
    const user = userEvent.setup();
    render(
      <LogRetentionView
        canDelete
        deleteAction={vi.fn()}
        download={async () => ({ status: "error" })}
        previewAction={async () => ({ status: "ok", before: "2026-06-07T16:00:00.000Z", eventCount: 40 })}
        schedule={schedule()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Download JSON" }));

    expect(await within(dialog).findByText("Couldn't download the logs. Try again.")).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Delete 40 events" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("opens the dialog at once with a skeleton while it counts", async () => {
    let answer: (value: { status: "ok"; before: string; eventCount: number }) => void = () => {};
    const previewAction = vi.fn(() => new Promise<{ status: "ok"; before: string; eventCount: number }>((resolve) => { answer = resolve; }));
    const user = userEvent.setup();
    render(<LogRetentionView canDelete deleteAction={vi.fn()} download={vi.fn()} previewAction={previewAction} schedule={schedule()} />);

    await user.click(screen.getByRole("button", { name: "Delete" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Save these logs first")).toBeTruthy();
    expect(dialog.querySelector('[data-slot="skeleton"]')).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "Download JSON" }) as HTMLButtonElement).disabled).toBe(true);

    answer({ status: "ok", before: "2026-06-07T16:00:00.000Z", eventCount: 40 });
    expect(await within(dialog).findByText(/40 events up to June 7, 2026 will be deleted/)).toBeTruthy();
    expect(dialog.querySelector('[data-slot="skeleton"]')).toBeNull();
  });

  it("says so when the schedule can't be read", () => {
    render(<LogRetentionView canDelete schedule={null} />);
    expect(screen.getByRole("alert").textContent).toContain("Couldn't load the retention schedule");
  });
});

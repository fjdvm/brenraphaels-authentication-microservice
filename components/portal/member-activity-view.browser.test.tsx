// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AuditLogEntry } from "@/lib/audit/audit-logs";
import type { SystemLogsResult } from "@/lib/audit/system-logs-query";

import { MemberActivityView } from "./member-activity-view";

const range = { from: "2026-11-11", to: "2026-11-17" };
const entry = (id: string, action: string): AuditLogEntry => ({
  id,
  occurredAt: new Date("2026-11-17T06:31:00Z"),
  system: "Portal",
  action,
  actionValue: "user.login",
  actor: "Fitz",
  target: "",
  outcome: "SUCCESS",
  description: "",
});

const ok = (...entries: AuditLogEntry[]): SystemLogsResult => ({ status: "ok", entries, nextCursor: null });

describe("MemberActivityView", () => {
  afterEach(cleanup);

  it("shows only the date range and Sort, the table and the warning", () => {
    render(<MemberActivityView defaultRange={range} initial={ok(entry("1", "Signed in"))} load={vi.fn()} />);

    expect(screen.getByRole("button", { name: /Last 7 days/ })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Sort" })).toBeTruthy();
    for (const name of ["System", "Action", "Outcome"]) expect(screen.queryByRole("combobox", { name })).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(within(screen.getByRole("table")).getByText("Signed in")).toBeTruthy();
    expect(screen.getByText("See something you didn't do? Change your password and tell an Admin.")).toBeTruthy();
  });

  it("sorts what is loaded without asking the service again, offering no User sort", async () => {
    const load = vi.fn();
    const user = userEvent.setup();
    const older = { ...entry("2", "Changed password"), occurredAt: new Date("2026-11-16T06:31:00Z") };
    render(<MemberActivityView defaultRange={range} initial={ok(entry("1", "Signed in"), older)} load={load} />);
    const shown = () => within(screen.getByRole("table")).getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell")[0].textContent);

    const sorts = within(screen.getByRole("combobox", { name: "Sort" })).getAllByRole("option").map((o) => o.textContent);
    expect(sorts).toEqual(["Newest first", "Oldest first", "Action A–Z"]);
    expect(shown()).toEqual(["Signed in", "Changed password"]);
    await user.selectOptions(screen.getByRole("combobox", { name: "Sort" }), "oldest");
    expect(shown()).toEqual(["Changed password", "Signed in"]);
    expect(load).not.toHaveBeenCalled();
  });

  it("asks for the chosen date range and shows what comes back", async () => {
    const load = vi.fn(async () => ok(entry("2", "Replied")));
    render(<MemberActivityView defaultRange={range} initial={ok(entry("1", "Signed in"))} load={load} />);

    fireEvent.click(screen.getByRole("button", { name: /Last 7 days/ }));
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-01" } });

    await waitFor(() => expect(screen.getByText("Replied")).toBeTruthy());
    expect(load).toHaveBeenLastCalledWith({ from: "2026-11-01T00:00:00.000+08:00", to: "2026-11-17T23:59:59.999+08:00" });
    expect(screen.queryByText("Signed in")).toBeNull();
  });

  it("says so when the service can't be read, and when nothing matches", () => {
    const failed = render(<MemberActivityView defaultRange={range} initial={{ status: "error" }} load={vi.fn()} />);
    expect(screen.getByRole("alert").textContent).toContain("Couldn't load your activity");
    failed.unmount();

    render(<MemberActivityView defaultRange={range} initial={ok()} load={vi.fn()} />);
    expect(screen.getByText(/Nothing here/)).toBeTruthy();
  });
});

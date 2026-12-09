// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ManagedUser } from "@/lib/admin/user-directory";

import { UserDirectory } from "./user-directory";

const user = (overrides: Partial<ManagedUser> & Pick<ManagedUser, "id" | "username">): ManagedUser => ({
  firstName: "Juan",
  lastName: "Dela Cruz",
  email: `${overrides.username.toLowerCase()}@example.com`,
  roleName: "Staff / Employee",
  isAdministrator: false,
  status: "Active",
  mustChangePassword: false,
  ...overrides,
});

const admin = user({ id: "u1", username: "2026-ADMIN-001", firstName: "Jude", lastName: "Nitram", roleName: "Admin", isAdministrator: true });
const ceo = user({ id: "u2", username: "2026-CE-002", firstName: "Cara", lastName: "Eo", roleName: "CEO", isAdministrator: true });
const staff = user({ id: "u3", username: "2026-FM-003", firstName: "Fitz", lastName: "Martin", status: "Awaiting first login" });
const deleted = user({ id: "u4", username: "2026-AB-004", firstName: "Ana", lastName: "Bautista", roleName: "Cashier", status: "Deleted" });

const actions = {
  resend: vi.fn(async () => ({ status: "success" as const, message: "Sent" })),
  remove: vi.fn(async () => ({ error: null })),
  restore: vi.fn(async () => ({ error: null })),
  deactivate: vi.fn(async () => ({ error: null })),
  reactivate: vi.fn(async () => ({ error: null })),
};

function renderDirectory(canWrite = true) {
  render(<UserDirectory actions={actions} signedInUserId="u1" canWrite={canWrite} users={[admin, ceo, staff, deleted]} />);
}

const DAY = 86_400_000;
const disabledUser = user({
  id: "u5", username: "2026-RS-005", firstName: "Rey", lastName: "Santos",
  cutOff: { at: new Date(Date.now() - DAY).toISOString(), reason: "Resigned", by: "Jude Nitram", setAt: new Date(Date.now() - 2 * DAY).toISOString(), remark: "Pending review of a cash count variance." },
});
const scheduledUser = user({
  id: "u6", username: "2026-TG-006", firstName: "Tess", lastName: "Garcia",
  cutOff: { at: "2099-12-31T15:59:00.000Z", reason: "Terminated" },
});
const deletedDisabled = user({
  id: "u7", username: "2026-DD-007", firstName: "Dan", lastName: "Dee", status: "Deleted",
  cutOff: { at: new Date(Date.now() - DAY).toISOString(), reason: "AWOL" },
});

const rows = () => screen.getAllByRole("row").slice(1);
const row = (username: string) => screen.getByRole("row", { name: new RegExp(username) });

describe("UserDirectory", () => {
  afterEach(cleanup);

  describe("pages", () => {
    const many = Array.from({ length: 23 }, (_, index) => {
      const n = String(index + 1).padStart(2, "0");
      return user({ id: `p${n}`, username: `2026-PG-0${n}`, firstName: `Person${n}`, lastName: "Page", roleName: index % 2 ? "Cashier" : "Staff / Employee" });
    });
    const renderMany = () => render(<UserDirectory actions={actions} signedInUserId="u1" canWrite users={many} />);

    it("shows 10 Users a page and moves with Previous and Next", async () => {
      const ui = userEvent.setup();
      renderMany();

      expect(rows()).toHaveLength(10);
      expect(screen.getByText("Showing 1–10 of 23")).toBeTruthy();
      expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(true);

      await ui.click(screen.getByRole("button", { name: "Next" }));
      expect(screen.getByText("Showing 11–20 of 23")).toBeTruthy();
      expect(row("2026-PG-011")).toBeTruthy();

      await ui.click(screen.getByRole("button", { name: "Next" }));
      expect(rows()).toHaveLength(3);
      expect(screen.getByText("Showing 21–23 of 23")).toBeTruthy();
      expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);

      await ui.click(screen.getByRole("button", { name: "Previous" }));
      expect(screen.getByText("Showing 11–20 of 23")).toBeTruthy();
    }, 20_000);

    it("starts again at page 1 when the search changes, and hides the pager for one page", async () => {
      const ui = userEvent.setup();
      renderMany();

      await ui.click(screen.getByRole("button", { name: "Next" }));
      await ui.type(screen.getByLabelText("Search name, username or email"), "Person0");

      expect(rows()).toHaveLength(9);
      expect(screen.queryByRole("navigation", { name: "Pages" })).toBeNull();
    });

    it("shows no pager when every User fits on one page", () => {
      renderDirectory();
      expect(screen.queryByRole("navigation", { name: "Pages" })).toBeNull();
    });
  });

  it("summarises the Users and lists each with their Role and status", () => {
    renderDirectory();

    const stats = screen.getByRole("list", { name: "User summary" });
    expect(within(stats).getByText("Total users").nextSibling?.textContent).toBe("4");
    expect(within(stats).getByText("Active").nextSibling?.textContent).toBe("3");
    expect(within(stats).getByText("Admins").nextSibling?.textContent).toBe("1");
    expect(within(stats).getByText("Deleted").nextSibling?.textContent).toBe("1");

    expect(within(row("2026-FM-003")).getByText("Fitz Martin")).toBeTruthy();
    expect(within(row("2026-FM-003")).getByText("Awaiting first login")).toBeTruthy();
    expect(within(row("2026-AB-004")).getByText("Cashier")).toBeTruthy();
  });

  it("narrows by Status and sorts by name, username or role", async () => {
    const events = userEvent.setup();
    renderDirectory();
    const usernames = () => rows().map((entry) => within(entry).getAllByRole("cell")[1].textContent);

    expect(usernames()).toEqual(["2026-AB-004", "2026-CE-002", "2026-FM-003", "2026-ADMIN-001"]);
    await events.selectOptions(screen.getByRole("combobox", { name: "Sort" }), "name-desc");
    expect(usernames()).toEqual(["2026-ADMIN-001", "2026-FM-003", "2026-CE-002", "2026-AB-004"]);
    await events.selectOptions(screen.getByRole("combobox", { name: "Sort" }), "role-asc");
    expect(usernames()).toEqual(["2026-ADMIN-001", "2026-AB-004", "2026-CE-002", "2026-FM-003"]);

    await events.selectOptions(screen.getByRole("combobox", { name: "Status" }), "Awaiting first login");
    expect(usernames()).toEqual(["2026-FM-003"]);
  });

  it("filters by tab, search and Role, and says so when nothing matches", async () => {
    const events = userEvent.setup();
    renderDirectory();

    await events.click(screen.getByRole("tab", { name: "Deleted 1" }));
    expect(rows()).toHaveLength(1);

    await events.click(screen.getByRole("tab", { name: "Active 3" }));
    await events.type(screen.getByRole("searchbox", { name: /search/i }), "fitz");
    expect(rows().map((entry) => entry.textContent)).toEqual([expect.stringContaining("2026-FM-003")]);

    await events.clear(screen.getByRole("searchbox", { name: /search/i }));
    await events.selectOptions(screen.getByRole("combobox", { name: "Role" }), "CEO");
    expect(rows().map((entry) => entry.textContent)).toEqual([expect.stringContaining("2026-CE-002")]);

    await events.type(screen.getByRole("searchbox", { name: /search/i }), "nobody");
    expect(screen.getByText("No users match these filters.")).toBeTruthy();
  });

  it("offers each User only the actions allowed today", () => {
    renderDirectory();

    expect(within(row("2026-FM-003")).getByRole("link", { name: "Manage access for 2026-FM-003" }).getAttribute("href")).toBe(
      "/admin/users/u3",
    );
    expect(within(row("2026-FM-003")).getByRole("button", { name: /resend credentials/i })).toBeTruthy();
    expect(within(row("2026-FM-003")).getByRole("button", { name: "Delete 2026-FM-003" })).toBeTruthy();
    expect(within(row("2026-CE-002")).getByRole("button", { name: "Delete 2026-CE-002" })).toBeTruthy();

    // Neither the signed-in Administrator nor an Admin can be deleted.
    expect(within(row("2026-ADMIN-001")).queryByRole("button", { name: /delete/i })).toBeNull();

    // A Deleted User can only be restored.
    expect(within(row("2026-AB-004")).getByRole("button", { name: "Restore 2026-AB-004" })).toBeTruthy();
    expect(within(row("2026-AB-004")).queryByRole("button", { name: /resend/i })).toBeNull();
  });

  it("shows a CEO no Access, Resend, Restore or Delete control, yet still searches, filters and lists", async () => {
    const events = userEvent.setup();
    renderDirectory(false);

    expect(screen.queryByRole("link", { name: /manage access/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /resend|delete|restore/i })).toBeNull();

    await events.type(screen.getByRole("searchbox", { name: /search/i }), "fitz");
    expect(rows().map((entry) => entry.textContent)).toEqual([expect.stringContaining("2026-FM-003")]);
    await events.click(screen.getByRole("tab", { name: "Deleted 1" }));
    expect(screen.getByText("No users match these filters.")).toBeTruthy();
  });

  describe("deactivation", () => {
    function renderWith(canWrite = true) {
      render(<UserDirectory actions={actions} signedInUserId="u1" canWrite={canWrite} users={[admin, staff, disabledUser, scheduledUser, deletedDisabled]} />);
    }

    it("shows a Deactivated status with the reason, and Access ends while a cut-off is ahead", () => {
      renderWith();

      expect(within(row("2026-RS-005")).getByText("Deactivated")).toBeTruthy();
      expect(within(row("2026-RS-005")).getByText("Resigned")).toBeTruthy();
      expect(within(row("2026-RS-005")).queryByText(/Access ends/)).toBeNull();
      expect(within(row("2026-TG-006")).getByText("Active")).toBeTruthy();
      expect(within(row("2026-TG-006")).getByText("Access ends 31 Dec 2099, 11:59 PM")).toBeTruthy();
      expect(within(row("2026-ADMIN-001")).queryByText(/Deactivated|Access ends/)).toBeNull();
      // A Deleted User stays Deleted, even if it was also cut off.
      expect(within(row("2026-DD-007")).getByText("Deleted")).toBeTruthy();
    });

    it("counts Deactivated Users apart from Active, with a tab that lists them", async () => {
      const events = userEvent.setup();
      renderWith();

      const stats = screen.getByRole("list", { name: "User summary" });
      expect(within(stats).getByText("Active").nextSibling?.textContent).toBe("3");
      expect(within(stats).getByText("Deactivated").nextSibling?.textContent).toBe("1");
      expect(screen.getByRole("tab", { name: /Deactivated 1/ })).toBeTruthy();

      await events.click(screen.getByRole("tab", { name: /Deactivated 1/ }));
      expect(rows().map((entry) => within(entry).getAllByRole("cell")[1].textContent)).toEqual(["2026-RS-005"]);
      await events.click(screen.getByRole("tab", { name: /^Active 3/ }));
      expect(screen.queryByText("2026-RS-005")).toBeNull();
    });

    it("offers Deactivate beside an icon-only Resend, but never for yourself", () => {
      renderWith();

      expect(within(row("2026-FM-003")).getByRole("button", { name: "Deactivate 2026-FM-003" })).toBeTruthy();
      expect(within(row("2026-FM-003")).getByRole("button", { name: /resend credentials/i }).textContent).toBe("");
      expect(within(row("2026-ADMIN-001")).queryByRole("button", { name: /deactivate/i })).toBeNull();
      expect(within(row("2026-ADMIN-001")).getByRole("button", { name: /resend credentials/i }).textContent).toBe("Resend");
      expect(within(row("2026-DD-007")).queryByRole("button", { name: /deactivate/i })).toBeNull();
    });

    it("hides Resend, Restore and Deactivate while Deactivated, and offers Reactivate", () => {
      renderWith();

      const entry = within(row("2026-RS-005"));
      expect(entry.queryByRole("button", { name: /resend/i })).toBeNull();
      expect(entry.queryByRole("button", { name: /deactivate 2026/i })).toBeNull();
      expect(entry.getByRole("button", { name: "Reactivate 2026-RS-005" })).toBeTruthy();
      expect(within(row("2026-DD-007")).queryByRole("button", { name: /restore/i })).toBeNull();
      // A scheduled cut-off has not deactivated anyone yet: Resend stays, and it can be replaced or cancelled.
      const scheduled = within(row("2026-TG-006"));
      expect(scheduled.getByRole("button", { name: /resend credentials/i })).toBeTruthy();
      expect(scheduled.getByRole("button", { name: "Deactivate 2026-TG-006" })).toBeTruthy();
      expect(scheduled.getByRole("button", { name: "Reactivate 2026-TG-006" })).toBeTruthy();
    });

    it("asks for confirmation, showing who deactivated and why, before reactivating", async () => {
      const events = userEvent.setup();
      actions.reactivate.mockClear();
      renderWith();

      await events.click(within(row("2026-RS-005")).getByRole("button", { name: "Reactivate 2026-RS-005" }));
      expect(actions.reactivate).not.toHaveBeenCalled();

      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByText("Reactivate Rey Santos?")).toBeTruthy();
      expect(within(dialog).getByText(/Deactivated by/)).toBeTruthy();
      expect(within(dialog).getByText("Pending review of a cash count variance.")).toBeTruthy();
      await events.click(within(dialog).getByRole("button", { name: "Reactivate access" }));

      expect(actions.reactivate).toHaveBeenCalledWith("u5");
    });

    it("requires a remark before it deactivates, then sends reason, remark and the moment", async () => {
      const events = userEvent.setup();
      actions.deactivate.mockClear();
      renderWith();

      await events.click(within(row("2026-FM-003")).getByRole("button", { name: "Deactivate 2026-FM-003" }));
      const dialog = screen.getByRole("dialog");
      await events.click(within(dialog).getByRole("button", { name: "Deactivate access" }));
      expect(within(dialog).getByRole("alert").textContent).toMatch(/Enter a remark/);
      expect(actions.deactivate).not.toHaveBeenCalled();

      await events.type(within(dialog).getByLabelText(/Remark/), "Pending review.");
      expect(within(dialog).getByText("15 / 300")).toBeTruthy();
      await events.selectOptions(within(dialog).getByLabelText("Reason"), "Other");
      await events.click(within(dialog).getByRole("button", { name: "Deactivate access" }));

      expect(actions.deactivate).toHaveBeenCalledWith("u3", { reason: "Other", remark: "Pending review.", when: "now" });
    });

    it("refuses a past date in the dialog and keeps it open to correct", async () => {
      const events = userEvent.setup();
      actions.deactivate.mockClear();
      renderWith();

      await events.click(within(row("2026-FM-003")).getByRole("button", { name: "Deactivate 2026-FM-003" }));
      const dialog = screen.getByRole("dialog");
      await events.type(within(dialog).getByLabelText(/Remark/), "Pending review.");
      await events.click(within(dialog).getByLabelText(/On a date and time/));
      await events.type(within(dialog).getByLabelText(/Cut-off date and time/), "2020-01-01T09:00");
      await events.click(within(dialog).getByRole("button", { name: "Deactivate access" }));

      expect(within(dialog).getByRole("alert").textContent).toBe("Choose a date and time in the future.");
      expect(actions.deactivate).not.toHaveBeenCalled();
    });

    it("shows a CEO the state and the tab but no control", () => {
      renderWith(false);

      expect(within(row("2026-RS-005")).getByText("Deactivated")).toBeTruthy();
      expect(within(row("2026-TG-006")).getByText(/Access ends/)).toBeTruthy();
      expect(screen.getByRole("tab", { name: /Deactivated 1/ })).toBeTruthy();
      expect(screen.queryByRole("button", { name: /deactivate |reactivate/i })).toBeNull();
    });
  });
});

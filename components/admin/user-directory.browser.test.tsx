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
  liftDisable: vi.fn(async () => ({ error: null })),
};

function renderDirectory(canWrite = true) {
  render(<UserDirectory actions={actions} signedInUserId="u1" canWrite={canWrite} users={[admin, ceo, staff, deleted]} />);
}

const DAY = 86_400_000;
const disabledUser = user({
  id: "u5", username: "2026-RS-005", firstName: "Rey", lastName: "Santos",
  cutOff: { at: new Date(Date.now() - DAY).toISOString(), reason: "Resigned" },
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

  describe("access cut-off", () => {
    function renderWith(canWrite = true) {
      render(<UserDirectory actions={actions} signedInUserId="u1" canWrite={canWrite} users={[admin, disabledUser, scheduledUser, deletedDisabled]} />);
    }

    it("shows the Disabled badge with its reason, and the Access ends line while a cut-off is scheduled", () => {
      renderWith();

      expect(within(row("2026-RS-005")).getByText("Disabled · Resigned")).toBeTruthy();
      expect(within(row("2026-RS-005")).queryByText(/Access ends/)).toBeNull();
      expect(within(row("2026-TG-006")).getByText("Access ends 31 Dec 2099, 11:59 PM")).toBeTruthy();
      expect(within(row("2026-TG-006")).queryByText(/Disabled/)).toBeNull();
      expect(within(row("2026-ADMIN-001")).queryByText(/Disabled|Access ends/)).toBeNull();
    });

    it("hides Resend credentials and Restore while the User is Disabled", () => {
      renderWith();

      expect(within(row("2026-RS-005")).queryByRole("button", { name: /resend/i })).toBeNull();
      expect(within(row("2026-DD-007")).queryByRole("button", { name: /restore/i })).toBeNull();
      // A scheduled cut-off has not disabled anyone yet.
      expect(within(row("2026-TG-006")).getByRole("button", { name: /resend credentials/i })).toBeTruthy();
    });

    it("asks for confirmation before lifting, then lifts for the Administrator", async () => {
      const events = userEvent.setup();
      actions.liftDisable.mockClear();
      renderWith();

      await events.click(within(row("2026-RS-005")).getByRole("button", { name: /lift disable for 2026-RS-005/i }));
      expect(actions.liftDisable).not.toHaveBeenCalled();

      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByText("Lift disable for Rey Santos?")).toBeTruthy();
      await events.click(within(dialog).getByRole("button", { name: "Lift disable" }));

      expect(actions.liftDisable).toHaveBeenCalledWith("u5");
    });

    it("gives a CEO the badges and the line but no control", () => {
      renderWith(false);

      expect(within(row("2026-RS-005")).getByText("Disabled · Resigned")).toBeTruthy();
      expect(within(row("2026-TG-006")).getByText(/Access ends/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: /lift disable/i })).toBeNull();
    });
  });
});

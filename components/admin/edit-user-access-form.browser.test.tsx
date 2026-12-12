// @vitest-environment jsdom

import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CutOffView } from "@/lib/access-cutoff/display";
import type { EditUserAccessFormState } from "@/lib/admin/user-access-form-state";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { toast } from "sonner";

import { EditUserAccessForm } from "./edit-user-access-form";

const roles = [
  { id: "r-staff", name: "Staff/Employee" },
  { id: "r-ceo", name: "CEO" },
];

const systems = [
  { id: "s-pos", name: "POS", modules: [{ id: "p-dash", name: "Dashboard" }, { id: "p-sales", name: "Sales Processing" }] },
  { id: "s-crms", name: "CRMS", modules: [{ id: "c-dash", name: "Dashboard" }] },
];

const reactivate = vi.fn(async () => ({ error: null }));

const user = {
  id: "u-1",
  roleId: "r-staff",
  activeModuleIds: ["p-sales"],
  firstName: "Juan",
  lastName: "Dela Cruz",
  username: "2026-JD-001",
  isDeleted: false,
  cutOff: null as CutOffView | null,
};

function renderForm(
  result: EditUserAccessFormState = { error: null, saved: true, fieldErrors: {} },
  overrides: Partial<typeof user> = {},
) {
  const action = vi.fn<(previous: EditUserAccessFormState, data: FormData) => Promise<EditUserAccessFormState>>();
  action.mockResolvedValue(result);
  render(<EditUserAccessForm action={action} reactivate={reactivate} roles={roles} systems={systems} user={{ ...user, ...overrides }} />);
  return action;
}

const group = (name: string) => within(screen.getByRole("group", { name }));
const box = (system: string, name: string) => group(system).getByRole("checkbox", { name }) as HTMLInputElement;

afterEach(() => {
  cleanup();
  push.mockReset();
  vi.clearAllMocks();
});

describe("Edit user access form", () => {
  it("opens as the Edit access dialog naming the User, their Username and Role", () => {
    renderForm();

    const dialog = within(screen.getByRole("dialog", { name: "Edit access · Juan Dela Cruz" }));
    expect(dialog.getByText(/2026-JD-001 · Staff\/Employee\. Changes apply the next time they open a system\./)).toBeTruthy();
    expect(group("POS").getByText("1 of 2")).toBeTruthy();
  });

  it("returns to User management when cancelled or closed with Escape, and has no corner X", async () => {
    const person = userEvent.setup();
    renderForm();

    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    await person.click(screen.getByRole("button", { name: "Cancel" }));
    expect(push).toHaveBeenLastCalledWith("/admin/users", { scroll: false });

    push.mockReset();
    await person.keyboard("{Escape}");
    expect(push).toHaveBeenLastCalledWith("/admin/users", { scroll: false });
  });

  it("refuses to edit a Deleted User until they are restored", () => {
    renderForm(undefined, { isDeleted: true });

    expect(screen.getByRole("status").textContent).toContain("restored");
    expect(screen.queryByRole("button", { name: /save access/i })).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getAllByRole("button", { name: "Back to users" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
  });

  it("closes back to User management once the save succeeds", async () => {
    const person = userEvent.setup();
    renderForm();

    await person.click(screen.getByRole("button", { name: /save access/i }));

    await vi.waitFor(() => expect(push).toHaveBeenCalledWith("/admin/users", { scroll: false }));
    expect(toast.success).toHaveBeenCalledWith("Access saved.");
  });

  it("stays open when the save fails", async () => {
    const person = userEvent.setup();
    renderForm({ error: "The changes were not saved.", saved: false, fieldErrors: {} });

    await person.click(screen.getByRole("button", { name: /save access/i }));

    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith("The changes were not saved."));
    expect(push).not.toHaveBeenCalled();
  });

  it("stays open while the save is in flight", async () => {
    const person = userEvent.setup();
    let finish: (state: EditUserAccessFormState) => void = () => {};
    const action = vi.fn<(previous: EditUserAccessFormState, data: FormData) => Promise<EditUserAccessFormState>>(
      () => new Promise((resolve) => (finish = resolve)),
    );
    render(<EditUserAccessForm action={action} reactivate={reactivate} roles={roles} systems={systems} user={user} />);

    await person.click(screen.getByRole("button", { name: /save access/i }));
    await person.keyboard("{Escape}");

    expect(push).not.toHaveBeenCalled();
    finish({ error: null, saved: true, fieldErrors: {} });
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith("Access saved."));
  });

  it("shows a spinner at once and toasts each save only when the server answers", async () => {
    const person = userEvent.setup();
    const saved: EditUserAccessFormState = { error: null, saved: true, fieldErrors: {} };
    const action = vi.fn<(previous: EditUserAccessFormState, data: FormData) => Promise<EditUserAccessFormState>>();
    let finish: (state: EditUserAccessFormState) => void = () => {};
    action.mockResolvedValueOnce(saved).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    render(<EditUserAccessForm action={action} reactivate={reactivate} roles={roles} systems={systems} user={user} />);

    await person.click(screen.getByRole("button", { name: /save access/i }));
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));

    await person.click(box("CREOMS", "Overview"));
    await person.click(screen.getByRole("button", { name: /save access/i }));

    expect((screen.getByRole("button", { name: /saving/i }) as HTMLButtonElement).disabled).toBe(true);
    expect(toast.success).toHaveBeenCalledTimes(1);

    finish({ error: null, saved: true, fieldErrors: {} });
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledTimes(2));
  });

  it("toasts the error once, then the retry's success", async () => {
    const person = userEvent.setup();
    const failed: EditUserAccessFormState = { error: "The changes were not saved.", saved: false, fieldErrors: {} };
    const action = vi.fn<(previous: EditUserAccessFormState, data: FormData) => Promise<EditUserAccessFormState>>();
    let finish: (state: EditUserAccessFormState) => void = () => {};
    action.mockResolvedValueOnce(failed).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    render(<EditUserAccessForm action={action} reactivate={reactivate} roles={roles} systems={systems} user={user} />);

    await person.click(screen.getByRole("button", { name: /save access/i }));
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith("The changes were not saved."));
    // The toast fires inside the action, a moment before the button leaves "Saving…".
    await person.click(await screen.findByRole("button", { name: /save access/i }));

    expect(screen.getByRole("button", { name: /saving/i })).toBeTruthy();
    expect(toast.success).not.toHaveBeenCalled();

    finish({ error: null, saved: true, fieldErrors: {} });
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith("Access saved."));
    expect(toast.error).toHaveBeenCalledTimes(1);
  });


  it("shows the User's current grants grouped by System with Select all", () => {
    renderForm();

    expect(box("POS", "Sales Processing").checked).toBe(true);
    expect(box("POS", "Dashboard").checked).toBe(false);
    expect(box("CREOMS", "Overview").checked).toBe(false);
    expect(box("POS", "Select all")).toBeTruthy();
  });

  it("Select all checks only that System", async () => {
    const person = userEvent.setup();
    renderForm();

    await person.click(box("CREOMS", "Select all"));

    expect(box("CREOMS", "Overview").checked).toBe(true);
    expect(box("POS", "Dashboard").checked).toBe(false);
  });

  it("changing the Role does not change the checked Modules", async () => {
    const person = userEvent.setup();
    renderForm();

    await person.selectOptions(screen.getByRole("combobox", { name: "Role" }), "r-ceo");

    expect(box("POS", "Sales Processing").checked).toBe(true);
    expect(box("POS", "Dashboard").checked).toBe(false);
  });

  it("submits the User, Role and complete Module selection, then confirms", async () => {
    const person = userEvent.setup();
    const action = renderForm();

    await person.click(box("POS", "Dashboard"));
    await person.click(box("POS", "Sales Processing"));
    await person.selectOptions(screen.getByRole("combobox", { name: "Role" }), "r-ceo");
    await person.click(screen.getByRole("button", { name: /save access/i }));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const data = action.mock.calls[0][1];
    expect(data.get("userId")).toBe("u-1");
    expect(data.get("roleId")).toBe("r-ceo");
    expect(data.getAll("moduleIds")).toEqual(["p-dash"]);
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith("Access saved."));
  });

  it("keeps the Administrator's edits and shows the error when saving fails", async () => {
    const person = userEvent.setup();
    renderForm({ error: "The changes were not saved. Reload the page and try again.", saved: false, fieldErrors: {} });

    await person.click(box("CREOMS", "Overview"));
    await person.click(screen.getByRole("button", { name: /save access/i }));

    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith("The changes were not saved. Reload the page and try again."));
    expect(box("CREOMS", "Overview").checked).toBe(true);
  });

  it("shows the Deactivated state and a Reactivate control on the detail", async () => {
    renderForm(undefined, { cutOff: { at: new Date(Date.now() - 1000).toISOString(), reason: "Terminated" } });

    expect(screen.getByText("Deactivated")).toBeTruthy();
    expect(screen.getByText("Terminated")).toBeTruthy();
    await userEvent.setup().click(screen.getByRole("button", { name: "Reactivate 2026-JD-001" }));
    await userEvent.setup().click(within(screen.getByRole("dialog", { name: /Reactivate Juan/ })).getByRole("button", { name: "Reactivate access" }));

    expect(reactivate).toHaveBeenCalledWith("u-1");
  });

  it("shows the Access ends line for a scheduled cut-off on the detail", () => {
    renderForm(undefined, { cutOff: { at: "2099-12-31T15:59:00.000Z", reason: "Resigned" } });

    expect(screen.getByText("Access ends 31 Dec 2099, 11:59 PM")).toBeTruthy();
    expect(screen.queryByText("Deactivated")).toBeNull();
  });

  it("unticks and disables what the new Role may not hold", async () => {
    const userEvents = userEvent.setup();
    const action = vi.fn<(previous: EditUserAccessFormState, data: FormData) => Promise<EditUserAccessFormState>>();
    action.mockResolvedValue({ error: null, saved: true, fieldErrors: {} });
    render(
      <EditUserAccessForm
        action={action}
        reactivate={reactivate}
        roles={[...roles, { id: "r-real-cashier", name: "Cashier" }]}
        systems={systems}
        user={{ ...user, activeModuleIds: ["p-sales", "c-dash"] }}
      />,
    );

    await userEvents.selectOptions(screen.getByLabelText("Role"), "r-real-cashier");

    expect(box("CREOMS", "Overview").checked).toBe(false);
    expect(box("CREOMS", "Overview").disabled).toBe(true);
    expect(box("POS", "Sales Processing").checked).toBe(true);
    await userEvents.click(screen.getByRole("button", { name: /save access/i }));
    await waitFor(() => expect(action).toHaveBeenCalled());
    expect(action.mock.calls[0][1].getAll("moduleIds")).toEqual(["p-sales"]);
  });
});

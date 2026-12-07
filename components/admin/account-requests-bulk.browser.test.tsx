// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AccountRequestRow } from "@/lib/admin/account-requests";

import { AccountRequestsView } from "./account-requests-view";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/actions/account-requests", () => ({ seeAccountRequestAction: vi.fn(async () => {}), resendRequestLoginAction: vi.fn(async () => ({ error: null })), declineAccountRequestAction: vi.fn(async () => ({ error: null })) }));
vi.mock("@/actions/account-requests-bulk", () => ({ bulkCreateRequestsAction: vi.fn(), bulkDeclineRequestsAction: vi.fn() }));
import { bulkCreateRequestsAction, bulkDeclineRequestsAction } from "@/actions/account-requests-bulk";

const row = (over: Partial<AccountRequestRow> & Pick<AccountRequestRow, "id" | "status">): AccountRequestRow => ({
  reference: `RQ-${over.id}`, sourceSystemName: "HRMS", personName: `Person ${over.id}`, workEmail: `${over.id}@work.test`, mobile: null, position: "Cashier", branch: "Cainta",
  startDate: "2026-11-03", neededFrom: "2026-11-02", note: null, requesterName: "Ana T.", roleName: "Staff / Employee", moduleIds: ["m1"],
  createdAt: "2026-11-13T01:40:00.000Z", accountCreatedAt: null, ...over,
});
const requests = [
  row({ id: "a", status: "new", personName: "Ada Santos" }),
  row({ id: "b", status: "seen", personName: "Ben Cruz", roleName: "Admin" }),
  row({ id: "c", status: "created", personName: "Cara Done" }),
];
const systems = [{ id: "s1", name: "POS", modules: [{ id: "m1", name: "Dashboard" }] }];
const view = (canWrite = true, rows = requests) => render(<AccountRequestsView canWrite={canWrite} heading={<h1>Account requests</h1>} now="2026-11-13T04:00:00.000Z" requests={rows} systems={systems} />);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("bulk create on the Account requests list", () => {
  it("puts a checkbox on New and Seen requests only, and the header one selects them all", async () => {
    view();
    await userEvent.click(screen.getByRole("tab", { name: "All" }));
    expect(screen.getByRole("checkbox", { name: "Select Ada Santos" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Select Ben Cruz" })).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: "Select Cara Done" })).toBeNull();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all requests" }));
    expect(screen.getByText("2 selected")).toBeTruthy();
  });

  it("selects only the requests in the current filter", async () => {
    view();
    await userEvent.selectOptions(screen.getByLabelText("Role"), "Admin");
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all requests" }));
    expect(screen.getByText("1 selected")).toBeTruthy();
  });

  it("replaces the filter row with the selection bar, and Clear brings the filters back", async () => {
    view();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select Ada Santos" }));
    const bar = screen.getByRole("group", { name: "Selected requests" });
    expect(within(bar).getByText("1 selected")).toBeTruthy();
    expect(within(bar).getByText("Staff / Employee")).toBeTruthy();
    expect(screen.queryByLabelText("Sort")).toBeNull();
    await userEvent.click(within(bar).getByRole("button", { name: "Clear" }));
    expect(screen.getByLabelText("Sort")).toBeTruthy();
  });

  it("lists the people, Roles and emails before anything is created", async () => {
    view();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all requests" }));
    await userEvent.click(screen.getByRole("button", { name: "Create accounts" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Create 2 accounts?")).toBeTruthy();
    expect(within(dialog).getByText("a@work.test")).toBeTruthy();
    expect(within(dialog).getByText(/Ben Cruz/)).toBeTruthy();
    expect(bulkCreateRequestsAction).not.toHaveBeenCalled();
  });

  it("shows each result, and keeps only the skipped requests selected", async () => {
    vi.mocked(bulkCreateRequestsAction).mockResolvedValue({ ok: true, rows: [
      { id: "a", reference: "RQ-a", personName: "Ada Santos", outcome: "created", username: "2026-AS-001" },
      { id: "b", reference: "RQ-b", personName: "Ben Cruz", outcome: "skipped", reason: "Needs a last name" },
    ] });
    view();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all requests" }));
    await userEvent.click(screen.getByRole("button", { name: "Create accounts" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create 2 accounts" }));
    expect(bulkCreateRequestsAction).toHaveBeenCalledWith(["a", "b"]);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Created · 2026-AS-001")).toBeTruthy();
    expect(within(dialog).getByText("Skipped · Needs a last name")).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(screen.getByText("1 selected")).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it("declines the selection with one reason and message, and shows what was skipped", async () => {
    vi.mocked(bulkDeclineRequestsAction).mockResolvedValue({ ok: true, rows: [
      { id: "a", reference: "RQ-a", personName: "Ada Santos", outcome: "declined" },
      { id: "b", reference: "RQ-b", personName: "Ben Cruz", outcome: "skipped", reason: "Already created" },
    ] });
    view();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all requests" }));
    await userEvent.click(screen.getByRole("button", { name: "Decline" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Decline 2 requests?")).toBeTruthy();
    await userEvent.selectOptions(within(dialog).getByLabelText("Reason"), "Duplicate request");
    await userEvent.type(within(dialog).getByLabelText("Message to requesters (optional)"), "Use the old one");
    await userEvent.click(within(dialog).getByRole("button", { name: "Decline 2 requests" }));
    expect(bulkDeclineRequestsAction).toHaveBeenCalledWith(["a", "b"], { reason: "Duplicate request", message: "Use the old one" });
    const result = await screen.findByRole("dialog");
    expect(within(result).getByText("Declined")).toBeTruthy();
    expect(within(result).getByText("Skipped · Already created")).toBeTruthy();
    await userEvent.click(within(result).getByRole("button", { name: "Done" }));
    expect(screen.getByText("1 selected")).toBeTruthy();
  });

  it("refuses more than 25 with the message and disables Create accounts", async () => {
    const many = Array.from({ length: 26 }, (_, i) => row({ id: `p${i}`, status: "new", personName: `Person ${i}` }));
    view(true, many);
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all requests" }));
    expect(screen.getByRole("alert").textContent).toBe("Select up to 25 at a time");
    expect((screen.getByRole("button", { name: "Create accounts" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows a CEO no checkboxes, bar or bulk buttons", async () => {
    view(false);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Create accounts" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
  });
});

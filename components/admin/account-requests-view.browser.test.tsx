// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AccountRequestRow } from "@/lib/admin/account-requests";

import { AccountRequestsView } from "./account-requests-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/actions/account-requests", () => ({ seeAccountRequestAction: vi.fn(async () => {}), resendRequestLoginAction: vi.fn(async () => ({ error: null })), declineAccountRequestAction: vi.fn(async () => ({ error: null })) }));
vi.mock("@/actions/account-requests-bulk", () => ({ bulkCreateRequestsAction: vi.fn(), bulkDeclineRequestsAction: vi.fn() }));
import { declineAccountRequestAction, seeAccountRequestAction } from "@/actions/account-requests";

const request = (overrides: Partial<AccountRequestRow> & Pick<AccountRequestRow, "id" | "status">): AccountRequestRow => ({
  reference: "RQ-0001",
  sourceSystemName: "HRMS",
  personName: "Carla Domingo",
  workEmail: "carla@brenraphaels.ph",
  mobile: "0917 220 4410",
  position: "Cashier",
  branch: "Cainta",
  startDate: "2026-11-03",
  neededFrom: "2026-11-02",
  note: "Please don't give her price changes.",
  requesterName: "Ana T.",
  roleName: "Staff / Employee",
  moduleIds: ["m1", "m2"],
  createdAt: "2026-11-13T01:40:00.000Z",
  accountCreatedAt: null,
  ...overrides,
});

const systems = [
  { id: "s1", name: "POS", modules: [{ id: "m1", name: "Dashboard" }, { id: "m2", name: "Sales Processing" }, { id: "m5", name: "Reports" }] },
  { id: "s2", name: "CRMS", modules: [{ id: "m3", name: "Orders" }] },
];
const now = "2026-11-13T04:00:00.000Z";
const heading = <h1>Account requests</h1>;

afterEach(cleanup);

describe("AccountRequestsView", () => {
  it("opens a created request from its recovery link with Resend login details available", () => {
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={[request({ id: "created-1", status: "created" })]} systems={systems} initialRequestId="created-1" />);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Resend login details" })).toBeTruthy();
    expect(within(dialog).queryByRole("link", { name: "Create account" })).toBeNull();
    expect(screen.getByRole("tab", { name: "Created 1", hidden: true }).getAttribute("aria-selected")).toBe("true");
  });
  const requests = [
    request({ id: "a", status: "new" }),
    request({ id: "b", status: "declined", personName: "Mark Villanueva", reference: "RQ-0002" }),
  ];

  it("shows summary cards, tab counts and only New requests first", () => {
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={requests} systems={systems} />);

    expect(screen.getByRole("tab", { name: "New 1" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Declined 1" })).toBeTruthy();
    expect(screen.getByText("Carla Domingo")).toBeTruthy();
    expect(screen.queryByText("Mark Villanueva")).toBeNull();
  });

  it("shows no chevron at the end of a row, since the whole row opens the request", () => {
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={requests} systems={systems} />);

    expect(screen.getByRole("table").querySelector('img[src$="chevron-right.svg"]')).toBeNull();
  });

  it("opens a request from anywhere on its row", async () => {
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={requests} systems={systems} />);
    await userEvent.click(screen.getByRole("cell", { name: "Ana T." }));

    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("filters, sorts and explains when filters hide every row", async () => {
    const rows = [
      request({ id: "a", status: "new", personName: "Carla Domingo", createdAt: "2026-11-12T01:00:00.000Z" }),
      request({ id: "c", status: "new", personName: "Ben Cruz", requesterName: "Jude N.", moduleIds: ["m3"], createdAt: "2026-11-13T01:00:00.000Z" }),
    ];
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={rows} systems={systems} />);
    const names = () => screen.getAllByRole("row").slice(1).map((row) => within(row).getByRole("button").textContent);

    expect(names()).toEqual(["Ben Cruzcarla@brenraphaels.ph", "Carla Domingocarla@brenraphaels.ph"]);
    await userEvent.selectOptions(screen.getByLabelText("Sort"), "Name Z–A");
    expect(names()[0]).toContain("Carla Domingo");

    await userEvent.selectOptions(screen.getByLabelText("System"), "s2");
    expect(names()).toHaveLength(1);
    expect(names()[0]).toContain("Ben Cruz");

    await userEvent.selectOptions(screen.getByLabelText("Requested by"), "Ana T.");
    expect(screen.getByText("No requests match these filters.")).toBeTruthy();
  });

  it("switches tabs", async () => {
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={requests} systems={systems} />);
    await userEvent.click(screen.getByRole("tab", { name: "All" }));

    expect(screen.getByText("Mark Villanueva")).toBeTruthy();
  });

  it("opens the detail dialog with access grouped by system and a create-from-request link", async () => {
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={requests} systems={systems} />);
    await userEvent.click(screen.getByText("Carla Domingo"));

    const dialog = screen.getByRole("dialog");
    const checkbox = (name: string) => within(dialog).getByRole("checkbox", { name }) as HTMLInputElement;
    const button = (name: string) => within(dialog).getByRole("button", { name }) as HTMLButtonElement;
    expect(within(dialog).getByText(/Account request · RQ-0001/)).toBeTruthy();
    expect(within(dialog).getByText("Note from Ana")).toBeTruthy();
    expect(within(dialog).getByText("2 of 3 modules")).toBeTruthy();
    expect(checkbox("Dashboard").checked).toBe(true);
    expect(checkbox("Reports").checked).toBe(false);
    expect(within(dialog).getByText(/No access requested for CRMS/)).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: "Create account" }).getAttribute("href")).toBe("/admin/users/new?request=a");
    expect(button("Decline…").disabled).toBe(false);
  });

  it("declines from the dialog with a reason and optional message", async () => {
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={requests} systems={systems} />);
    await userEvent.click(screen.getByText("Carla Domingo"));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Decline…" }));

    const dialog = screen.getAllByRole("dialog").at(-1)!;
    expect(within(dialog).getByText("Decline this request?")).toBeTruthy();
    expect(within(dialog).getByText(/Ana T\. will be told why/)).toBeTruthy();
    await userEvent.selectOptions(within(dialog).getByLabelText("Reason"), "Already has an account");
    await userEvent.type(within(dialog).getByLabelText("Message to requester (optional)"), "Use the old one");
    await userEvent.click(within(dialog).getByRole("button", { name: "Decline request" }));

    expect(declineAccountRequestAction).toHaveBeenCalledWith("a", { reason: "Already has an account", message: "Use the old one" });
  });

  it("does not offer Decline on a request that is already closed", async () => {
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={requests} systems={systems} />);
    await userEvent.click(screen.getByRole("tab", { name: "Declined 1" }));
    await userEvent.click(screen.getByText("Mark Villanueva"));

    expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "Decline…" })).toBeNull();
  });

  it("explains an empty list", () => {
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={[]} systems={systems} />);

    expect(screen.getByText(/No account requests yet/)).toBeTruthy();
  });

  it("shows an error with Retry when requests could not be read", () => {
    render(<AccountRequestsView canWrite heading={heading} now={now} requests={null} systems={[]} />);

    expect(screen.getByRole("alert").textContent).toContain("Could not load Account requests");
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  describe("as a CEO (View access)", () => {
    const all = [request({ id: "a", status: "new" }), request({ id: "c", status: "created", personName: "Liza Pascual", reference: "RQ-0003" })];

    it("reads the tabs and counts, opens a request without marking it Seen, and shows no write control", async () => {
      vi.mocked(seeAccountRequestAction).mockClear();
      render(<AccountRequestsView canWrite={false} heading={heading} now={now} requests={all} systems={systems} />);
      expect(screen.getByRole("tab", { name: "Created 1" })).toBeTruthy();

      await userEvent.click(screen.getByText("Carla Domingo"));
      const dialog = screen.getByRole("dialog");
      expect(within(dialog).getByText(/Account request · RQ-0001/)).toBeTruthy();
      expect(seeAccountRequestAction).not.toHaveBeenCalled();
      for (const name of ["Decline…", "Create account", "Resend login details"]) {
        expect(within(dialog).queryByRole("button", { name })).toBeNull();
        expect(within(dialog).queryByRole("link", { name })).toBeNull();
      }
    });

    it("shows no Resend login details on a created request", async () => {
      render(<AccountRequestsView canWrite={false} heading={heading} now={now} requests={all} systems={systems} />);
      await userEvent.click(screen.getByRole("tab", { name: "Created 1" }));
      await userEvent.click(screen.getByText("Liza Pascual"));

      expect(within(screen.getByRole("dialog")).queryByRole("button", { name: "Resend login details" })).toBeNull();
    });
  });
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EmptyState } from "@/components/ui/empty-state";
import { StatusTabs } from "@/components/ui/status-tabs";

afterEach(cleanup);

describe("StatusTabs", () => {
  const tabs = [
    { key: "new", label: "New", count: 2 },
    { key: "all", label: "All" },
  ] as const;

  it("names each tab with its count, marks the active one and reports a click", () => {
    const onSelect = vi.fn();
    render(<StatusTabs active="new" label="Filter by status" onSelect={onSelect} tabs={tabs} />);

    expect(screen.getByRole("tablist", { name: "Filter by status" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "New 2" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "All" }).getAttribute("aria-selected")).toBe("false");

    fireEvent.click(screen.getByRole("tab", { name: "All" }));
    expect(onSelect).toHaveBeenCalledWith("all");
  });

  it("renders link tabs as a nav with aria-current on the active one", () => {
    render(
      <StatusTabs
        active="b"
        label="Views"
        tabs={[
          { key: "a", label: "A", href: "/a" },
          { key: "b", label: "B", href: "/b" },
        ]}
      />,
    );

    expect(screen.getByRole("navigation", { name: "Views" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "B" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "A" }).getAttribute("aria-current")).toBeNull();
  });

  it("shows the filter row under the tabs", () => {
    render(
      <StatusTabs active="new" label="Filter by status" tabs={tabs}>
        <input aria-label="Search" />
      </StatusTabs>,
    );
    expect(screen.getByRole("textbox", { name: "Search" })).toBeTruthy();
  });
});

describe("EmptyState", () => {
  it("shows the title, the helpful line and an action", () => {
    render(<EmptyState action={<button type="button">Clear</button>} description="Try another tab." title="Nothing here." />);

    expect(screen.getByText("Nothing here.")).toBeTruthy();
    expect(screen.getByText("Try another tab.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Clear" })).toBeTruthy();
  });

  it("drops the dashed card when bare", () => {
    const { container } = render(<EmptyState bare title="None" />);
    expect((container.firstChild as HTMLElement).className).not.toContain("border-dashed");
  });
});

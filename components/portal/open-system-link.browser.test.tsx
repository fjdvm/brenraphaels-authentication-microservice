// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { OpenSystemLink } from "./open-system-link";

describe("OpenSystemLink", () => {
  afterEach(cleanup);

  it("opens the System in a new tab and shows no loading card", () => {
    render(<OpenSystemLink name="CRMS" url="https://crms.example.com" />);
    const link = screen.getByRole("link", { name: /Open CRMS/ });
    expect(link.getAttribute("href")).toBe("https://crms.example.com");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");

    fireEvent.click(link);

    expect(screen.queryByText("Opening CRMS…")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

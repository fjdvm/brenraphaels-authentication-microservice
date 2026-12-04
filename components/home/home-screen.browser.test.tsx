// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { HomeScreen } from "./home-screen";

afterEach(cleanup);

describe("Home page", () => {
  it("shows the Lockup and the tagline", () => {
    render(<HomeScreen />);

    expect(screen.getByText("Bren Raphael's")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "A taste of heritage, run with care." })).toBeTruthy();
  });

  it("sends Get Started to the staff log in and Join our growing family to the careers page", () => {
    render(<HomeScreen />);

    expect(screen.getByRole("link", { name: "Get Started" }).getAttribute("href")).toBe("/login");
    expect(screen.getByRole("link", { name: "Join our growing family" }).getAttribute("href")).toBe(
      "https://shop.buildwrite.me/careers",
    );
  });
});

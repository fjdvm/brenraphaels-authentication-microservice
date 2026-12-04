// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/actions/auth", () => ({ changePasswordAction: vi.fn(), resetPasswordAction: vi.fn() }));
vi.mock("./use-system-return", () => ({ useSystemReturn: () => false }));

import { ChangePasswordForm } from "./change-password-form";
import { ResetPasswordForm } from "./reset-password-form";

afterEach(cleanup);

const met = () =>
  screen
    .getAllByRole("listitem")
    .filter((chip) => chip.getAttribute("data-met") === "true")
    .map((chip) => chip.textContent);

describe.each([
  ["Set a new password", () => render(<ResetPasswordForm token="token" />)],
  ["Change your password", () => render(<ChangePasswordForm />)],
])("%s requirement chips", (_screen, renderForm) => {
  it("ticks each requirement as the new password meets it", async () => {
    const user = userEvent.setup();
    renderForm();

    expect(screen.getByRole("list", { name: "Password requirements" })).toBeTruthy();
    expect(met()).toEqual([]);

    await user.type(screen.getByLabelText("New password"), "ubeubeube");
    expect(met()).toEqual(["8+ characters"]);

    await user.type(screen.getByLabelText("New password"), "U1!");
    expect(met()).toEqual(["8+ characters", "Uppercase letter", "Number", "Special character"]);
  });
});

// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const forgotPasswordAction = vi.hoisted(() => vi.fn());
vi.mock("@/actions/auth", () => ({ forgotPasswordAction }));

import { ForgotPasswordForm } from "./forgot-password-form";

afterEach(() => {
  cleanup();
  forgotPasswordAction.mockReset();
});

async function requestLink(email: string) {
  const user = userEvent.setup();
  render(<ForgotPasswordForm />);
  await user.type(screen.getByLabelText("Email"), email);
  await user.click(screen.getByRole("button", { name: /send reset link/i }));
}

describe("ForgotPasswordForm", () => {
  it("shows Check your email for the address the User entered once the request is accepted", async () => {
    forgotPasswordAction.mockResolvedValue({ error: null, message: "sent" });
    await requestLink("someone@company.com");

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
    expect(screen.getByText(/A reset link is on its way to someone@company\.com\. The link expires in 15 minutes\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: /back to log in/i }).getAttribute("href")).toBe("/login");
    expect(screen.queryByLabelText("Email")).toBeNull();
  });

  it("keeps the form and shows the error when the request is refused", async () => {
    forgotPasswordAction.mockResolvedValue({ error: "Enter a valid email." });
    await requestLink("someone@company.com");

    expect((await screen.findByRole("alert")).textContent).toBe("Enter a valid email.");
    expect(screen.getByRole("heading", { name: "Forgot your password?" })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Check your email" })).toBeNull();
  });

  it("shows a spinner and does not claim the link was sent until the server answers", async () => {
    let settle: (state: { error: string | null; message?: string }) => void = () => {};
    forgotPasswordAction.mockReturnValue(new Promise((resolve) => (settle = resolve)));

    await requestLink("someone@company.com");

    expect((await screen.findByRole("button", { name: /sending/i })).hasAttribute("disabled")).toBe(true);
    expect(screen.queryByRole("heading", { name: "Check your email" })).toBeNull();

    await act(async () => settle({ error: null, message: "sent" }));
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeTruthy();
  });

  it("says when no account uses the email, and keeps the form", async () => {
    forgotPasswordAction.mockResolvedValue({ error: "No account uses this email. Check it or contact your administrator." });
    await requestLink("nobody@company.com");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "No account uses this email. Check it or contact your administrator.",
    );
    expect(screen.queryByRole("heading", { name: "Check your email" })).toBeNull();
  });

  it("turns the button off with a live countdown while the attempt limit lasts, then back on", async () => {
    forgotPasswordAction.mockResolvedValue({ error: "Too many attempts. Try again in 1 minute.", retryAfterSeconds: 2 });
    await requestLink("someone@company.com");

    const waiting = await screen.findByRole("button", { name: /try again in 0:0[12]/i });
    expect(waiting.hasAttribute("disabled")).toBe(true);
    expect((await screen.findByRole("alert")).textContent).toMatch(/^Too many attempts\. Try again in 0:0[12]\.$/);

    const ready = await screen.findByRole("button", { name: /send reset link/i }, { timeout: 4000 });
    expect(ready.hasAttribute("disabled")).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

// @vitest-environment jsdom

import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const loginAction = vi.hoisted(() => vi.fn());
vi.mock("@/actions/auth", () => ({ loginAction }));

import { LoginForm } from "./login-form";

// A held sign-in must settle before the next test: React keeps an unsettled action
// entangled with every later transition.
let settleSignIn: (state: { error: string | null }) => void = () => {};

function holdSignIn() {
  loginAction.mockReturnValue(new Promise((resolve) => (settleSignIn = resolve)));
}

afterEach(async () => {
  await act(async () => settleSignIn({ error: null }));
  cleanup();
  loginAction.mockReset();
});

async function submitCredentials() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Username"), "2026-JD-001");
  await user.type(screen.getByLabelText("Password"), "a-password");
  await user.click(screen.getByRole("button", { name: /log in/i }));
}

describe("LoginForm while signing in", () => {
  it("shows Logging in… on the button and no loading card while credentials are checked", async () => {
    holdSignIn();
    render(<LoginForm passwordWasReset={false} />);

    await submitCredentials();

    await screen.findByRole("button", { name: /logging in/i });
    expect(screen.queryByText(/signing you in/i)).toBeNull();
    expect(screen.queryByText("Checking your access to each system")).toBeNull();
  });

  it("shows the error when sign-in is refused", async () => {
    holdSignIn();
    render(<LoginForm passwordWasReset={false} />);
    await submitCredentials();
    await screen.findByRole("button", { name: /logging in/i });

    await act(async () => settleSignIn({ error: "Invalid credentials" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Invalid credentials");
  });

  it("hides the earlier error while the next attempt is being checked", async () => {
    loginAction.mockResolvedValueOnce({ error: "Invalid credentials" });
    render(<LoginForm passwordWasReset={false} />);
    await submitCredentials();
    expect((await screen.findByRole("alert")).textContent).toBe("Invalid credentials");

    holdSignIn();
    // The form clears the password after an attempt, so it is typed again.
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Password"), "another-password");
    await user.click(screen.getByRole("button", { name: /log in/i }));

    await screen.findByRole("button", { name: /logging in/i });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("LoginForm attempt limit", () => {
  it("turns Log in off with a live countdown while the limit lasts, then back on", async () => {
    loginAction.mockResolvedValue({ error: "Too many attempts. Try again in 1 minute.", retryAfterSeconds: 2 });
    render(<LoginForm passwordWasReset={false} />);
    await submitCredentials();

    const waiting = await screen.findByRole("button", { name: /try again in 0:0[12]/i });
    expect(waiting.hasAttribute("disabled")).toBe(true);
    expect((await screen.findByRole("alert")).textContent).toMatch(/^Too many attempts\. Try again in 0:0[12]\.$/);

    const ready = await screen.findByRole("button", { name: /log in/i }, { timeout: 4000 });
    expect(ready.hasAttribute("disabled")).toBe(false);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

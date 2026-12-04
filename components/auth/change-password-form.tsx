"use client";

import { useActionState, useState } from "react";

import { changePasswordAction, type FormState } from "@/actions/auth";
import { SubmitButton } from "@/components/ui/submit-button";
import { MIN_PASSWORD_LENGTH } from "@/lib/validations/auth";

import {
  AuthHeading,
  FormAlert,
  ReturnRequestFields,
  type ReturnRequestProps,
  authFieldsClass,
  authFormClass,
} from "./auth-card";
import { PasswordInput } from "./password-input";
import { PasswordRequirements } from "./password-requirements";
import { useSystemReturn } from "./use-system-return";
import { useReportLoading } from "@/hooks/use-loading-bar";

const initialState: FormState = { error: null };

// Figma has no Change password frame; it follows the Log in frame.
export function ChangePasswordForm(returnRequest: ReturnRequestProps) {
  const [password, setPassword] = useState("");
  const [state, formAction, isPending] = useActionState(changePasswordAction, initialState);
  // Keep the loading bar up while the browser leaves for the System.
  const leaving = useSystemReturn(state.navigateTo);
  useReportLoading(isPending || leaving);

  return (
    <form action={formAction} className={authFormClass}>
      <AuthHeading
        title="Change your password"
        description="Enter the temporary password you were emailed, then choose a new one before continuing."
      />
      <ReturnRequestFields {...returnRequest} />
      <div className={authFieldsClass}>
        <PasswordInput
          autoComplete="current-password"
          id="currentPassword"
          label="Temporary password"
          name="currentPassword"
        />
        <PasswordInput
          autoComplete="new-password"
          id="password"
          label="New password"
          minLength={MIN_PASSWORD_LENGTH}
          name="password"
          onChange={setPassword}
        />
        <PasswordRequirements password={password} />
        <PasswordInput
          autoComplete="new-password"
          id="confirmation"
          label="Confirm new password"
          minLength={MIN_PASSWORD_LENGTH}
          name="confirmation"
        />
        {state.error && !isPending ? <FormAlert tone="error">{state.error}</FormAlert> : null}
        <SubmitButton label="Change password" pendingLabel="Saving…" />
      </div>
    </form>
  );
}

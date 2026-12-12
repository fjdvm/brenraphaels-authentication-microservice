import type { ReactNode } from "react";

import { cn } from "@/lib/utils/cn";
import { uiLabel } from "@/lib/utils/ui-label";

/** The signed-in User as the shell shows them; never anything a browser must not hold. */
export type ShellUser = {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  roleName: string;
};

export function initialsOf({ firstName, lastName }: Pick<ShellUser, "firstName" | "lastName">) {
  return `${firstName.trim().charAt(0)}${lastName.trim().charAt(0)}`.toUpperCase();
}

const AVATAR_SIZES = {
  sm: "size-8 text-xs",
  md: "size-9 text-[13px]",
  lg: "size-11 text-[15px]",
} as const;

export function UserAvatar({
  user,
  size,
  tone = "solid",
}: {
  user: Pick<ShellUser, "firstName" | "lastName">;
  size: keyof typeof AVATAR_SIZES;
  /** Figma's user table shows Administrators solid and everyone else soft. */
  tone?: "solid" | "soft";
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-semibold leading-[normal]",
        tone === "solid" ? "bg-identity text-identity-foreground" : "bg-identity-soft text-identity",
        AVATAR_SIZES[size],
      )}
    >
      {initialsOf(user)}
    </span>
  );
}

/**
 * The purple sidebar's profile card (owner's design, 2026-12-12): initials, name, "Role · username",
 * the email on hover, and the `action` (Log out) on the right.
 */
export function UserCard({ user, action }: { user: ShellUser; action?: ReactNode }) {
  return (
    <section aria-label="Signed in as" className="flex w-full items-center gap-3 rounded-2xl bg-white/10 p-3">
      <span
        aria-hidden="true"
        className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[#cdb8e6] text-sm font-semibold leading-[normal] text-[#2a0f3f]"
      >
        {initialsOf(user)}
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
        <p className="w-full truncate text-[15px] font-semibold leading-tight text-white" title={user.email}>
          {user.firstName} {user.lastName}
        </p>
        <p className="w-full truncate text-xs leading-tight text-[#e5d8f3]">
          <span>{uiLabel(user.roleName)}</span> · <span>{user.username}</span>
        </p>
      </div>
      {action}
    </section>
  );
}

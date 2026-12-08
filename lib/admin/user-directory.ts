import type { CutOffView } from "@/lib/access-cutoff/display";
import { isDisabled } from "@/lib/access-cutoff/rule";
import { SUPER_ADMIN_ROLE_NAME } from "@/lib/seed-data";

export type UserStatus = "Active" | "Awaiting first login" | "Deactivated" | "Deleted";

export type ManagedUser = {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  roleName: string;
  /** Whether the User's Role confers administrative authority (Super Admin or CEO). */
  isAdministrator: boolean;
  status: UserStatus;
  /** Whether the User has yet to sign in; a restored User returns to Awaiting first login. */
  mustChangePassword: boolean;
  /** HRMS's cut-off, set while the User is scheduled to be or already is Disabled. */
  cutOff?: CutOffView | null;
};

/** A Delete or Restore the Administrator has asked for, to show before the server confirms it. */
export type LifecycleChange = { userId: string; to: "deleted" | "restored" };

export function applyLifecycleChange(users: ManagedUser[], { userId, to }: LifecycleChange): ManagedUser[] {
  return users.map((user) => {
    if (user.id !== userId) return user;
    if (to === "deleted") return { ...user, status: "Deleted" };

    return { ...user, status: user.mustChangePassword ? "Awaiting first login" : "Active" };
  });
}

/**
 * A User whose cut-off has passed is Deactivated (the Disabled User, ADR-0007). It is worked out from the clock when the screen draws,
 * not stored, so a cut-off passing needs no job; a Deleted User stays Deleted.
 */
export function withCutOffStatus(users: ManagedUser[], now: Date): ManagedUser[] {
  return users.map((user) =>
    user.status !== "Deleted" && user.cutOff && isDisabled(new Date(user.cutOff.at), now) ? { ...user, status: "Deactivated" } : user,
  );
}

export type UserSummary = { total: number; active: number; superAdmins: number; deactivated: number; deleted: number };

/** Active counts every User who can log in, including those Awaiting first login; Deactivated and Deleted Users are counted apart. */
export type UserTab = "all" | "active" | "deactivated" | "deleted";

/** `status` narrows further than the tabs can, for example to Users Awaiting first login. */
export type UserFilter = { tab: UserTab; query: string; role: string; status?: "" | UserStatus };

export type UserSort = "name-asc" | "name-desc" | "username-asc" | "role-asc";

export function summarizeUsers(users: ManagedUser[]): UserSummary {
  const live = users.filter((user) => user.status !== "Deleted");
  const deactivated = live.filter((user) => user.status === "Deactivated").length;

  return {
    total: users.length,
    active: live.length - deactivated,
    superAdmins: live.filter((user) => user.roleName === SUPER_ADMIN_ROLE_NAME).length,
    deactivated,
    deleted: users.length - live.length,
  };
}

export function filterUsers(users: ManagedUser[], { tab, query, role, status }: UserFilter): ManagedUser[] {
  const needle = query.trim().toLowerCase();

  return users.filter((user) => {
    if (tab === "active" && (user.status === "Deleted" || user.status === "Deactivated")) return false;
    if (tab === "deactivated" && user.status !== "Deactivated") return false;
    if (tab === "deleted" && user.status !== "Deleted") return false;
    if (role && user.roleName !== role) return false;
    if (status && user.status !== status) return false;
    if (!needle) return true;

    return [`${user.firstName} ${user.lastName}`, user.username, user.email].some((field) =>
      field.toLowerCase().includes(needle),
    );
  });
}

const fullName = (user: ManagedUser) => `${user.firstName} ${user.lastName}`;

/** A sorted copy; the input is left untouched. Ties fall back to the name, so the order is stable. */
export function sortUsers(users: ManagedUser[], sort: UserSort): ManagedUser[] {
  const byName = (a: ManagedUser, b: ManagedUser) => fullName(a).localeCompare(fullName(b));
  const compare: Record<UserSort, (a: ManagedUser, b: ManagedUser) => number> = {
    "name-asc": byName,
    "name-desc": (a, b) => byName(b, a),
    "username-asc": (a, b) => a.username.localeCompare(b.username),
    "role-asc": (a, b) => a.roleName.localeCompare(b.roleName) || byName(a, b),
  };

  return [...users].sort(compare[sort]);
}

"use client";

import { ChevronLeft, ChevronRight, Key, Search } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";

import { AccessCutOffStatus } from "@/components/admin/access-cut-off-status";
import { DeactivateButton } from "@/components/admin/deactivate-button";
import { ReactivateButton } from "@/components/admin/reactivate-button";
import { ResendCredentialsButton } from "@/components/admin/resend-credentials-button";
import { UserLifecycleButton } from "@/components/admin/user-lifecycle-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterSelect, filterField as field } from "@/components/ui/filter-select";
import { StatusTabs } from "@/components/ui/status-tabs";
import { useOptimisticUpdate } from "@/hooks/use-optimistic-update";
import {
  applyLifecycleChange,
  filterUsers,
  sortUsers,
  summarizeUsers,
  type LifecycleChange,
  type ManagedUser,
  type UserSort,
  type UserStatus,
  type UserTab,
  withCutOffStatus,
} from "@/lib/admin/user-directory";
import type { ResendOutcome } from "@/lib/admin/user-form-state";
import type { LifecycleFormState } from "@/lib/admin/user-lifecycle-state";
import { describeCutOff } from "@/lib/access-cutoff/display";
import type { DeactivationInput } from "@/lib/validations/cutoff";
import { SUPER_ADMIN_ROLE_NAME } from "@/lib/seed-data";
import { cn } from "@/lib/utils/cn";
import { uiLabel } from "@/lib/utils/ui-label";

type LifecycleAction = (previous: LifecycleFormState, data: FormData) => Promise<LifecycleFormState>;

type Props = {
  users: ManagedUser[];
  /** The signed-in Administrator, who can never delete themselves. */
  signedInUserId: string;
  /** Full access shows Access, Resend, Restore and Delete; View access shows none of them. */
  canWrite: boolean;
  actions: {
    resend: (userId: string) => Promise<ResendOutcome>;
    remove: LifecycleAction;
    restore: LifecycleAction;
    /** Deactivate and Reactivate (a manual cut-off and its removal); offered only with Full access. */
    deactivate: (userId: string, input: DeactivationInput) => Promise<LifecycleFormState>;
    reactivate: (userId: string) => Promise<LifecycleFormState>;
  };
};

const STATUS_BADGE: Record<UserStatus, "success" | "warning" | "danger"> = {
  Active: "success",
  "Awaiting first login": "warning",
  Deactivated: "warning",
  Deleted: "danger",
};

const panel = "rounded-xl border border-panel-border bg-surface";
const STATUSES: { value: "" | UserStatus; label: string }[] = [
  { value: "", label: "All statuses" },
  { value: "Active", label: "Active" },
  { value: "Awaiting first login", label: "Awaiting first login" },
  { value: "Deactivated", label: "Deactivated" },
  { value: "Deleted", label: "Deleted" },
];
const SORTS: { value: UserSort; label: string }[] = [
  { value: "name-asc", label: "Name A–Z" },
  { value: "name-desc", label: "Name Z–A" },
  { value: "username-asc", label: "Username A–Z" },
  { value: "role-asc", label: "Role A–Z" },
];

const PAGE_SIZE = 10;

/** Figma "Portal · User management": summary, filters and the Users table. */
export function UserDirectory({ users: confirmedUsers, signedInUserId, canWrite, actions }: Props) {
  const { value: optimisticUsers, refusal, run } = useOptimisticUpdate(confirmedUsers, applyLifecycleChange);
  // The clock is read once per draw: a cut-off passing needs no job, the screen simply shows it.
  const now = new Date();
  const users = withCutOffStatus(optimisticUsers, now);
  const [tab, setTab] = useState<UserTab>("all");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const searchId = useId();
  const [status, setStatus] = useState<"" | UserStatus>("");
  const [sort, setSort] = useState<UserSort>("name-asc");
  const [page, setPage] = useState(0);

  const summary = summarizeUsers(users);
  const shown = sortUsers(filterUsers(users, { tab, query, role, status }), sort);
  // Paged in the browser: the screen already holds every User. Clamped when a filter or delete shrinks the list.
  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount - 1);
  const pageStart = currentPage * PAGE_SIZE;
  const paged = shown.slice(pageStart, pageStart + PAGE_SIZE);
  /** Any change to what is shown starts again at page 1. */
  const refilter = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(0);
  };
  const refusedUser = refusal && users.find((user) => user.id === refusal.change.userId);
  const refusalMessage = refusal
    ? `${refusal.change.to === "deleted" ? "Could not delete" : "Could not restore"} ${refusedUser ? refusedUser.username : "the user"}: ${refusal.reason}`
    : null;

  // The row rolls back on its own; the toast says why.
  useEffect(() => {
    if (refusalMessage) toast.error(refusalMessage);
  }, [refusal]); // eslint-disable-line react-hooks/exhaustive-deps -- once per refusal, not per re-render

  function change(to: LifecycleChange["to"], userId: string) {
    const action = to === "deleted" ? actions.remove : actions.restore;
    const data = new FormData();
    data.set("userId", userId);

    run({ userId, to }, () => action({ error: null }, data));
  }

  const roles = [...new Set(users.map((user) => user.roleName))].sort((a, b) => a.localeCompare(b));

  const stats = [
    { label: "Total users", value: summary.total, hint: "In the portal" },
    { label: "Active", value: summary.active, hint: "Can log in" },
    { label: "Admins", value: summary.superAdmins, hint: "Full access to every system" },
    { label: "Deactivated", value: summary.deactivated, hint: "Can be reactivated" },
    { label: "Deleted", value: summary.deleted, hint: "Can be restored" },
  ];
  const tabs: { value: UserTab; label: string; count: number }[] = [
    { value: "all", label: "All", count: summary.total },
    { value: "active", label: "Active", count: summary.active },
    { value: "deactivated", label: "Deactivated", count: summary.deactivated },
    { value: "deleted", label: "Deleted", count: summary.deleted },
  ];

  return (
    <>
      <ul aria-label="User summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {stats.map((stat) => (
          <li className={cn(panel, "flex flex-col gap-1.5 px-5 py-4 leading-[normal]")} key={stat.label}>
            <p className="text-[13px] font-medium text-on-surface-variant">{stat.label}</p>
            <p className="text-2xl font-semibold text-foreground">{stat.value}</p>
            <p className="text-xs text-on-surface-variant">{stat.hint}</p>
          </li>
        ))}
      </ul>

      <StatusTabs
        active={tab}
        label="Filter by status"
        onSelect={refilter(setTab)}
        tabs={tabs.map((entry) => ({ key: entry.value, label: entry.label, count: entry.count }))}
      >
        <div className="flex flex-wrap items-center gap-3">
          <label className={cn(field, "w-full focus-within:ring-2 focus-within:ring-ring sm:w-70")} htmlFor={searchId}>
            <Search aria-hidden="true" className="size-4 shrink-0 text-placeholder" />
            <span className="sr-only">Search name, username or email</span>
            <input
              className="w-full min-w-0 bg-transparent text-foreground outline-none placeholder:text-placeholder"
              id={searchId}
              onChange={(event) => refilter(setQuery)(event.target.value)}
              placeholder="Search name, username or email"
              type="search"
              value={query}
            />
          </label>
          <FilterSelect
            label="Role"
            onChange={refilter(setRole)}
            options={[{ value: "", label: "All roles" }, ...roles.map((name) => ({ value: name, label: uiLabel(name) }))]}
            value={role}
          />
          <FilterSelect label="Status" onChange={(value) => refilter(setStatus)(value as "" | UserStatus)} options={STATUSES} value={status} />
          <FilterSelect label="Sort" onChange={(value) => refilter(setSort)(value as UserSort)} options={SORTS} value={sort} />
        </div>
      </StatusTabs>

      {shown.length === 0 ? (
        <EmptyState description="Try another tab, filter or search." title="No users match these filters." />
      ) : (
        <div className={cn(panel, "overflow-x-auto px-5 py-1")}>
          <table className="w-full min-w-240 table-fixed text-left leading-[normal]">
            <thead className="text-xs font-medium text-on-surface-variant">
              <tr className="border-b border-table-divider">
                <th className="w-45 py-3 font-medium" scope="col">
                  Name
                </th>
                <th className="w-37.5 py-3 font-medium" scope="col">
                  Username
                </th>
                <th className="w-57.5 py-3 font-medium" scope="col">
                  Email
                </th>
                <th className="w-35 py-3 font-medium" scope="col">
                  Role
                </th>
                <th className="w-22.5 py-3 font-medium" scope="col">
                  Status
                </th>
                <th className="py-3 font-medium" scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {paged.map((user) => {
                const isDeleted = user.status === "Deleted";
                const cutOff = describeCutOff(user.cutOff, now);
                const isDisabled = cutOff?.state === "disabled";
                const canDeactivate = !isDeleted && !isDisabled && user.id !== signedInUserId;
                const canDelete = !isDeleted && user.id !== signedInUserId && user.roleName !== SUPER_ADMIN_ROLE_NAME;

                return (
                  <tr className="border-b border-table-divider" key={user.id}>
                    <td className="py-3.5 pr-3">
                      <span className="block truncate text-sm font-medium text-foreground" title={`${user.firstName} ${user.lastName}`}>
                        {user.firstName} {user.lastName}
                      </span>
                    </td>
                    <td className="truncate py-3.5 pr-3 text-[13px] font-medium text-badge-muted-foreground">{user.username}</td>
                    <td className="truncate py-3.5 pr-3 text-sm text-nav-foreground" title={user.email}>
                      {user.email}
                    </td>
                    <td className="py-3.5 pr-3">
                      <Badge className="whitespace-nowrap" variant={user.isAdministrator ? "identity" : "muted"}>
                        {uiLabel(user.roleName)}
                      </Badge>
                    </td>
                    <td className="py-3.5 pr-3">
                      <Badge className="whitespace-nowrap" variant={STATUS_BADGE[user.status]}>
                        {user.status}
                      </Badge>
                      <AccessCutOffStatus cutOff={user.cutOff} now={now} showBadge={false} />
                    </td>
                    <td className="py-3.5">
                      {canWrite ? (
                        <div className="flex items-start justify-end gap-2">
                          <Button asChild size="row" variant="row-action">
                            <Link aria-label={`Manage access for ${user.username}`} href={`/admin/users/${user.id}`} scroll={false}>
                              <Key aria-hidden="true" />
                              Access
                            </Link>
                          </Button>
                          {isDisabled ? null : isDeleted ? (
                            <UserLifecycleButton
                              mode="restore"
                              onConfirm={(userId) => change("restored", userId)}
                              name={`${user.firstName} ${user.lastName}`}
                              userId={user.id}
                              username={user.username}
                            />
                          ) : (
                            <ResendCredentialsButton action={() => actions.resend(user.id)} compact={canDeactivate} username={user.username} />
                          )}
                          {canDeactivate ? (
                            <DeactivateButton action={actions.deactivate} name={`${user.firstName} ${user.lastName}`} userId={user.id} username={user.username} />
                          ) : null}
                          {user.cutOff && !isDeleted ? (
                            <ReactivateButton action={actions.reactivate} cutOff={user.cutOff} name={`${user.firstName} ${user.lastName}`} userId={user.id} username={user.username} />
                          ) : null}
                          {canDelete ? (
                            <UserLifecycleButton
                              mode="delete"
                              onConfirm={(userId) => change("deleted", userId)}
                              name={`${user.firstName} ${user.lastName}`}
                              userId={user.id}
                              username={user.username}
                            />
                          ) : null}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {shown.length > PAGE_SIZE ? (
            <nav aria-label="Pages" className="flex items-center gap-2 border-t border-table-divider pt-3 pb-2 leading-[normal]">
              <p className="flex-1 text-[13px] text-on-surface-variant">
                Showing {pageStart + 1}–{pageStart + paged.length} of {shown.length}
              </p>
              <Button disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)} size="row" variant="row-action">
                <ChevronLeft aria-hidden="true" />
                Previous
              </Button>
              <Button disabled={currentPage >= pageCount - 1} onClick={() => setPage(currentPage + 1)} size="row" variant="row-action">
                <ChevronRight aria-hidden="true" />
                Next
              </Button>
            </nav>
          ) : null}
        </div>
      )}
    </>
  );
}

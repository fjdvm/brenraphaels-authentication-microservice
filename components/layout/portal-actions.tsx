"use client";

import { Loader2, LogOut } from "lucide-react";
import { useState } from "react";
import { useFormStatus } from "react-dom";

import { logoutAction } from "@/actions/auth";
import { NotificationBell } from "@/components/layout/notification-bell";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader } from "@/components/ui/dialog";
import { cn } from "@/lib/utils/cn";
import { useReportLoading, useTrackedTransition } from "@/hooks/use-loading-bar";

export { NotificationBell as NotificationButton };

function LogoutSubmitButton() {
  const { pending } = useFormStatus();
  useReportLoading(pending);

  return (
    <Button aria-busy={pending} disabled={pending} size="cta" type="submit" variant="identity">
      {pending ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
      {pending ? "Logging out…" : "Log out"}
    </Button>
  );
}

// The sidebar's is a square icon button on the purple profile card (owner's design, 2026-12-12); the Staff header's is inline text.
const LOGOUT_LAYOUTS = {
  sidebar: "size-10 shrink-0 rounded-xl border-white/25 bg-transparent p-0 text-white hover:bg-white/10 hover:text-white",
  header: "px-2.5 py-1.5 text-[13px]",
} as const;

type LogoutButtonProps = {
  layout: keyof typeof LOGOUT_LAYOUTS;
  /** What logging out ends, under the dialog's title. */
  description: string;
};

export function LogoutButton({ layout, description }: LogoutButtonProps) {
  const [isLogoutDialogOpen, setIsLogoutDialogOpen] = useState(false);
  const [isLoggingOut, startLogout] = useTrackedTransition();

  return (
    // Signing out in flight keeps the dialog open until the redirect.
    <Dialog onOpenChange={(open) => isLoggingOut || setIsLogoutDialogOpen(open)} open={isLogoutDialogOpen}>
      <Button
        aria-label={layout === "sidebar" ? "Log out" : undefined}
        className={cn("h-auto rounded-lg leading-[normal] text-foreground", LOGOUT_LAYOUTS[layout])}
        onClick={() => setIsLogoutDialogOpen(true)}
        title={layout === "sidebar" ? "Log out" : undefined}
        type="button"
        variant="outline"
      >
        {/* Figma "btn/Log out" in the Member top bar is text only. */}
        {layout === "sidebar" ? <LogOut aria-hidden="true" className="size-[18px]" /> : "Log out"}
      </Button>

      <DialogContent className="max-w-110">
        <DialogHeader description={description} icon={<LogOut aria-hidden="true" />} title="Log out?" />
        <DialogFooter>
          <DialogClose asChild>
            <Button size="cta" type="button" variant="row-action">
              Cancel
            </Button>
          </DialogClose>
          <form action={() => startLogout(logoutAction)}>
            <LogoutSubmitButton />
          </form>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

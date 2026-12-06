import type { Notifier } from "../notifications/notifications";

/** Administrators get the existing best-effort bell notice when HRMS disables or schedules a User. Never throws, never fails the call. */
export async function noticeAdministrators(ports: { administratorIds(): Promise<string[]>; notify: Notifier }, username: string, when: "now" | "scheduled", at: Date): Promise<void> {
  try {
    const body = when === "now" ? `HRMS cut off access for ${username}.` : `HRMS scheduled an access cut-off for ${username} at ${at.toISOString()}.`;
    await Promise.all((await ports.administratorIds()).map(userId => ports.notify({
      userId, type: "access.cutoff", title: when === "now" ? "Access cut off by HRMS" : "Access cut-off scheduled by HRMS", body,
    })));
  } catch (error) {
    console.error("Could not notify Administrators of an access cut-off", error);
  }
}

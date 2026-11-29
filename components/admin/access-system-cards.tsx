import { ArrowUpRight, LayoutGrid } from "lucide-react";

import { pluralModules, systemStyle } from "@/components/portal/system-style";
import { SystemWordmark, systemNameFontClass, systemNameFontStyle } from "@/components/portal/system-wordmark";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import type { AccessibleSystem } from "@/lib/portal/accessible-systems";
import { uiLabel } from "@/lib/utils/ui-label";

/**
 * Figma "Portal · Access": one card per Accessible System. A card only opens the
 * System's configured destination; the System still decides Module access itself.
 */
export function AccessSystemCards({ systems }: { systems: AccessibleSystem[] }) {
  if (systems.length === 0) {
    return (
      <EmptyState
        description="You don't have access to any Systems. An Administrator needs to grant you access before you can launch one."
        icon={LayoutGrid}
        title="No Systems available yet"
      />
    );
  }

  return (
    <ul className="grid gap-4 md:grid-cols-2">
      {systems.map((system) => {
        const style = systemStyle(system.iconName);
        const Icon = style.icon;

        return (
          <li key={system.id}>
            <a
              className="group flex h-full flex-col gap-4 rounded-xl border border-panel-border bg-surface px-6 pt-6 pb-5.5 leading-[normal] outline-none transition-shadow hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring"
              href={system.url}
            >
              <span className="flex h-25 items-center justify-between">
                {style.wordmark ? (
                  <SystemWordmark src={style.wordmark} />
                ) : (
                  <span className={`flex size-12 items-center justify-center rounded-xl ${style.tile}`}>
                    <Icon aria-hidden="true" className={`size-6 ${style.accent}`} strokeWidth={1.75} />
                  </span>
                )}
                <Badge variant="muted">
                  {system.grantedModules} of {system.totalModules} {pluralModules(system.totalModules)}
                </Badge>
              </span>
              <span className="flex flex-col gap-1.5">
                {style.fullName ? (
                  <span className={`text-xl leading-tight ${systemNameFontClass}`} style={systemNameFontStyle}>
                    {style.fullName}
                  </span>
                ) : (
                  <span className="text-xl font-bold text-foreground">{uiLabel(system.name)}</span>
                )}
                {system.description ? (
                  <span className="text-sm text-on-surface-variant">{system.description}</span>
                ) : null}
              </span>
              <span aria-hidden="true" className="h-px w-full bg-table-divider" />
              <span className={`mt-auto flex items-center gap-1.5 text-sm font-semibold ${style.accent}`}>
                Open {uiLabel(system.name)}
                <ArrowUpRight
                  aria-hidden="true"
                  className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                />
              </span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}

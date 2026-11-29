import Link from "next/link";

import { cn } from "@/lib/utils/cn";

export interface StatusTab<K extends string = string> {
  key: K;
  label: React.ReactNode;
  /** A number, or a skeleton while it loads. Left out, no pill shows. */
  count?: React.ReactNode;
  /** URL-driven tab: renders a prefetched Link with aria-current. */
  href?: string;
}

const TAB =
  "-mb-px flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 py-3 text-[13px] leading-[normal] outline-none focus-visible:ring-2 focus-visible:ring-ring";
const ON = "border-identity font-semibold text-identity";
const OFF = "border-transparent font-medium text-badge-muted-foreground hover:text-foreground";

function Count({ value, active }: { value: React.ReactNode; active: boolean }) {
  return (
    <span
      className={cn(
        "rounded-full px-1.5 text-[11px] font-semibold",
        active ? "bg-identity text-white" : "bg-identity-soft text-on-surface-variant",
      )}
    >
      {value}
    </span>
  );
}

/**
 * The one tab strip for every page (the CREOMS Approvals look): underline tabs in a white card, with an optional
 * filter row under a divider. Tabs with an `href` are links (URL state); without one they are buttons (page state).
 */
export function StatusTabs<K extends string>({
  label,
  tabs,
  active,
  onSelect,
  children,
  plain = false,
  className,
}: {
  label: string;
  tabs: readonly StatusTab<K>[];
  active: K | undefined;
  onSelect?: (key: K) => void;
  children?: React.ReactNode;
  /** Inside a panel that already has a border: no card, just the tabs on an underline. */
  plain?: boolean;
  className?: string;
}) {
  const links = tabs.some((tab) => tab.href);
  const items = tabs.map((tab) => {
    const on = tab.key === active;
    const body = (
      <>
        {tab.label}
        {tab.count !== undefined && (
          <>
            {" "}
            <Count active={on} value={tab.count} />
          </>
        )}
      </>
    );

    return tab.href ? (
      <Link aria-current={on ? "page" : undefined} className={cn(TAB, on ? ON : OFF)} href={tab.href} key={tab.key} prefetch>
        {body}
      </Link>
    ) : (
      <button
        aria-selected={on}
        className={cn(TAB, on ? ON : OFF)}
        key={tab.key}
        onClick={() => onSelect?.(tab.key)}
        role="tab"
        type="button"
      >
        {body}
      </button>
    );
  });

  const strip = cn(
    "flex gap-5 overflow-x-auto",
    plain ? "border-b border-panel-border" : "px-4",
    !plain && children && "border-b border-panel-border",
  );

  return (
    <div className={cn("shrink-0", !plain && "rounded-xl border border-panel-border bg-surface", className)}>
      {links ? (
        <nav aria-label={label} className={strip}>
          {items}
        </nav>
      ) : (
        <div aria-label={label} className={strip} role="tablist">
          {items}
        </div>
      )}
      {children && <div className={plain ? "py-3" : "px-4 py-3"}>{children}</div>}
    </div>
  );
}

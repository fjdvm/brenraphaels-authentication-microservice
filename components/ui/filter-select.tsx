import { ChevronDown } from "lucide-react";
import { useId, type ReactNode } from "react";

import { cn } from "@/lib/utils/cn";

export const filterField = "flex items-center gap-2 rounded-lg border border-input bg-surface px-3 py-[9px] text-sm leading-[normal]";

type Props = {
  /** The accessible name; the visible text is the selected option. */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** The choices, or pass `<option>`s as children instead. */
  options?: { value: string; label: string }[];
  children?: ReactNode;
};

/** The admin tables' filter and sort dropdown: a native select with a chevron. */
export function FilterSelect({ label, value, onChange, options, children }: Props) {
  const id = useId();

  return (
    <div className="relative">
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <select
        className={cn(filterField, "field-sizing-content appearance-none pr-9 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring")}
        id={id}
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {options?.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-on-surface-variant"
      />
    </div>
  );
}

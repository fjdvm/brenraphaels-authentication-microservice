import Image from "next/image";

import { cn } from "@/lib/utils/cn";

/** The Figma chef tile: the app icon on a white rounded square. */
export function BrandTile({
  size = 48,
  bordered = false,
  className,
}: {
  size?: number;
  bordered?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden bg-white",
        bordered && "border border-brand-lockup-border",
        className,
      )}
      style={{ width: size, height: size, borderRadius: size / 4 }}
    >
      <Image
        alt=""
        className="object-contain"
        fill
        sizes={`${size}px`}
        src="/images/brand/logo-tile.png"
        style={{ padding: size * 0.0625 }}
      />
    </div>
  );
}

/**
 * The Figma "Logo/Lockup" for the Enterprise Suite: chef tile with "Bren Raphael's"
 * and the suite or system name beside it. Light is for white backgrounds, Dark for purple ones.
 * The text wraps rather than clipping.
 */
export function BrandLockup({
  tone = "Light",
  subtitle = "Enterprise Suite",
  short = false,
  className,
}: {
  tone?: "Light" | "Dark";
  /** The line under "Bren Raphael's": the suite by default, or a System's full name. */
  subtitle?: string;
  /** The purple sidebar's sentence-case subtitle (owner's design, 2026-12-12) instead of the small uppercase one. */
  short?: boolean;
  className?: string;
}) {
  const dark = tone === "Dark";

  return (
    <div className={cn("flex items-center gap-3 text-left", className)}>
      <BrandTile bordered={!dark} />
      <div className="flex min-w-0 flex-1 flex-col gap-[3px] font-semibold">
        <p
          className={cn(
            "whitespace-nowrap font-[family-name:var(--font-fraunces)] text-[20px] leading-normal",
            dark ? "text-white" : "text-brand-lockup-title",
          )}
          style={{ fontVariationSettings: '"SOFT" 0, "WONK" 1' }}
        >
          Bren Raphael&apos;s
        </p>
        <p
          className={cn(
            short
              ? "truncate text-[13px] font-normal leading-tight"
              : "text-[9px] uppercase leading-[12px] tracking-[1.1px]",
            dark
              ? short
                ? "text-[#e5d8f3]"
                : "text-brand-lockup-subtitle-dark"
              : "text-brand-lockup-subtitle",
          )}
        >
          {subtitle}
        </p>
      </div>
    </div>
  );
}

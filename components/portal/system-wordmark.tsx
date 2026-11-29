import Image from "next/image";

import { cn } from "@/lib/utils/cn";

/** The wordmark PNGs are 600 px wide; height keeps their aspect ratio. */
const WORDMARK_WIDTH = 600;
const WORDMARK_HEIGHT = 198;

/** The "Bren Raphael's" script wordmark cut from a System's logo. */
export function SystemWordmark({ src, className }: { src: string; className?: string }) {
  return (
    <Image
      alt="Bren Raphael's"
      className={cn("h-14 w-auto object-contain object-left", className)}
      height={WORDMARK_HEIGHT}
      src={src}
      width={WORDMARK_WIDTH}
    />
  );
}

/** A System's full name in the Enterprise Suite lockup font (Fraunces), as on the logos. */
export const systemNameFontClass =
  "font-[family-name:var(--font-fraunces)] font-semibold text-brand-lockup-title";
export const systemNameFontStyle = { fontVariationSettings: '"SOFT" 0, "WONK" 1' } as const;

import type { Viewport } from "next";

/**
 * Every screen always shows the desktop layout. Phones lay the page out
 * 1280px wide and zoom out to fit, so every `md:`/`lg:` breakpoint and
 * `matchMedia` check resolves to desktop. `initialScale` is cleared to drop
 * Next's default `initial-scale=1`, which would otherwise keep the phone
 * zoomed in. Pinch-zoom stays enabled.
 */
export const desktopViewport: Viewport = {
  width: 1280,
  initialScale: undefined,
};

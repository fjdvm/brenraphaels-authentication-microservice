import { describe, expect, it } from "vitest";

import { desktopViewport } from "./desktop-viewport";

describe("desktopViewport", () => {
  it("lays every screen out at desktop width", () => {
    expect(desktopViewport.width).toBe(1280);
  });

  it("clears the default initial-scale so phones zoom out to fit", () => {
    expect("initialScale" in desktopViewport).toBe(true);
    expect(desktopViewport.initialScale).toBeUndefined();
  });

  it("keeps pinch-zoom enabled", () => {
    expect(desktopViewport.userScalable).not.toBe(false);
    expect(desktopViewport.maximumScale).toBeUndefined();
  });
});

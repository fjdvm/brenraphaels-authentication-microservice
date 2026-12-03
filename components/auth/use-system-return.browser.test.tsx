// @vitest-environment jsdom

import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSystemReturn } from "./use-system-return";

describe("useSystemReturn", () => {
  const assign = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("location", { ...window.location, assign });
  });

  afterEach(() => {
    cleanup();
    assign.mockReset();
    vi.unstubAllGlobals();
  });

  it("opens the resumed authorize request with a full-page navigation", () => {
    const path = "/api/integrations/authorize?system=HRMS&state=s";
    const { result } = renderHook(() => useSystemReturn(path));

    expect(assign).toHaveBeenCalledWith(path);
    expect(result.current).toBe(true);
  });

  it.each([
    ["nothing to resume", undefined],
    ["another Portal path", "/admin"],
    ["an absolute URL", "https://evil.example.com/api/integrations/authorize?x"],
    ["a protocol-relative URL", "//evil.example.com/api/integrations/authorize?x"],
  ])("does nothing for %s", (_name, target) => {
    const { result } = renderHook(() => useSystemReturn(target));

    expect(assign).not.toHaveBeenCalled();
    expect(result.current).toBe(false);
  });
});

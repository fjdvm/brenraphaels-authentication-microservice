"use client";

import { useEffect } from "react";

const AUTHORIZE_PATH = "/api/integrations/authorize?";

/**
 * Opens a System's resumed authorize request with a full-page navigation. The authorize
 * endpoint ends in a cross-origin 302 to the System's callback, which the App Router's
 * client navigation can't follow. Only the Portal's own authorize path is ever opened.
 */
export function useSystemReturn(navigateTo: string | undefined): boolean {
  const target = navigateTo?.startsWith(AUTHORIZE_PATH) ? navigateTo : undefined;

  useEffect(() => {
    if (target) {
      window.location.assign(target);
    }
  }, [target]);

  return Boolean(target);
}

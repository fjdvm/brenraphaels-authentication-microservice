import { Box, Contact, LayoutGrid, Store, Users, type LucideIcon } from "lucide-react";

import type { FigmaIconName } from "@/components/ui/figma-icon";

type SystemStyle = {
  icon: LucideIcon;
  /** The Figma icon of Systems the Member frames show (CREOMS, IMS); others use the Lucide icon. */
  figmaIcon?: FigmaIconName;
  tile: string;
  accent: string;
  /** The "Bren Raphael's" wordmark cut from the System's logo; the card shows it instead of the icon tile. */
  wordmark?: string;
  /** The System's full name, set under the wordmark in the Enterprise Suite lockup font. */
  fullName?: string;
};

// Keys match SeedSystem.iconName; unknown keys fall back to a generic, neutral style.
const SYSTEM_STYLES: Record<string, SystemStyle> = {
  users: {
    icon: Users,
    figmaIcon: "user-26",
    tile: "bg-system-crms",
    accent: "text-system-crms-foreground",
    wordmark: "/images/brand/systems/crms-wordmark.png",
    fullName: "Customer Relationship & Ecommerce Ordering Management System",
  },
  contact: {
    icon: Contact,
    tile: "bg-system-hrms",
    accent: "text-system-hrms-foreground",
    wordmark: "/images/brand/systems/hrms-wordmark.png",
    fullName: "Human Resource Management System",
  },
  package: {
    icon: Box,
    figmaIcon: "box-26",
    tile: "bg-system-ims",
    accent: "text-system-ims-foreground",
    wordmark: "/images/brand/systems/ims-wordmark.png",
    fullName: "Inventory Management System",
  },
  store: {
    icon: Store,
    tile: "bg-system-pos",
    accent: "text-system-pos-foreground",
    wordmark: "/images/brand/systems/pos-wordmark.png",
    fullName: "Point of Sale System",
  },
};

const FALLBACK_STYLE: SystemStyle = { icon: LayoutGrid, tile: "bg-badge-muted", accent: "text-foreground" };

/** Figma's per-System icon, icon tile and accent colour. */
export function systemStyle(iconName: string | null): SystemStyle {
  return (iconName && SYSTEM_STYLES[iconName]) || FALLBACK_STYLE;
}

export const pluralModules = (count: number) => `module${count === 1 ? "" : "s"}`;

import { Shield } from "lucide-react";
import Link from "next/link";

import { BrandLockup } from "@/components/brand/brand-lockup";
import { BrandPhotoSlides, brandPhotoOverlayClass } from "@/components/brand/brand-photo-slides";

/** The purple panel (45% of the width, up to 860px) beside the form on every Portal auth screen. Hidden below `lg`. */
export function AuthBrandPanel() {
  return (
    <aside className="relative isolate hidden w-[45%] max-w-[860px] shrink-0 flex-col overflow-hidden bg-[#361a56] lg:flex">
      <BrandPhotoSlides frame="panel" className="absolute inset-0 -z-20" sizes="45vw" />
      <div aria-hidden="true" className={`absolute inset-0 -z-10 ${brandPhotoOverlayClass}`} />
      <div className="relative flex flex-1 flex-col gap-8 px-16 pb-11 pt-14">
        <Link aria-label="Bren Raphael's home" className="self-start rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-white/70" href="/home">
          <BrandLockup tone="Dark" />
        </Link>
        <div className="flex-1" />
        <div className="flex w-[470px] max-w-full flex-col gap-4">
          <p className="text-[11px]/[normal] font-semibold uppercase tracking-[1.54px] text-auth-panel-subtitle">
            Internal system · Staff only
          </p>
          <p className="font-[family-name:var(--font-libre-serif)] text-[54px]/[1.15] text-white">
            A taste of heritage, run with care.
          </p>
        </div>
        <div className="flex-[2]" />
        <div className="flex items-center gap-2 text-xs/[normal]">
          <Shield aria-hidden="true" className="size-[15px] shrink-0 text-auth-panel-note" />
          <p className="flex-1 text-auth-panel-note">Protected sign-in with email verification</p>
          <p className="text-auth-panel-copyright">© 2026 Bren Raphael&apos;s · Internal use</p>
        </div>
      </div>
    </aside>
  );
}

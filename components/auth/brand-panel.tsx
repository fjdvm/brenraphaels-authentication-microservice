import { Shield } from "lucide-react";
import Image from "next/image";

import { BrandLockup } from "@/components/brand/brand-lockup";

// The team photos that crossfade behind the panel (`.brand-slide` in app/globals.css: 18s cycle,
// 6s each). The negative delays start every photo mid-cycle so the first one shows at once.
const SLIDES = [
  { src: "/images/brand/booth.webp", position: "object-[55%_center]", delay: "0s" },
  { src: "/images/brand/farm-team.webp", position: "object-[45%_bottom]", delay: "-12s" },
  { src: "/images/brand/warehouse-team.webp", position: "object-[center_70%]", delay: "-6s" },
] as const;

/** The 620px purple panel beside the form on every Portal auth screen. Hidden below `lg`. */
export function AuthBrandPanel() {
  return (
    <aside className="relative isolate hidden w-[620px] shrink-0 flex-col overflow-hidden bg-[#361a56] lg:flex">
      <div aria-hidden="true" className="absolute inset-0 -z-20">
        {SLIDES.map(({ src, position, delay }, index) => (
          <Image
            key={src}
            src={src}
            alt=""
            fill
            priority={index === 0}
            sizes="620px"
            className={`brand-slide object-cover ${position}`}
            style={{ animationDelay: delay }}
          />
        ))}
      </div>
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(54_26_86/0.6)_0%,rgb(54_26_86/0.85)_55%,rgb(31_15_49/0.96)_100%)]"
      />
      <div className="relative flex flex-1 flex-col gap-8 px-16 pb-11 pt-14">
        <BrandLockup tone="Dark" />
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

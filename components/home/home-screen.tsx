import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { BrandLockup } from "@/components/brand/brand-lockup";
import { BrandPhotoSlides, brandPhotoOverlayClass } from "@/components/brand/brand-photo-slides";
import { Button } from "@/components/ui/button";

export const CAREERS_URL = "https://shop.buildwrite.me/careers";

/** The public landing page: one screen, never scrolls, over the crossfading team photos. */
export function HomeScreen() {
  return (
    <main className="relative isolate flex h-svh flex-col overflow-hidden bg-[#361a56]">
      <BrandPhotoSlides frame="wide" className="absolute inset-0 -z-20" sizes="100vw" />
      <div aria-hidden="true" className={`absolute inset-0 -z-10 ${brandPhotoOverlayClass}`} />

      <header className="px-6 pt-8 sm:px-16 sm:pt-14">
        <BrandLockup tone="Dark" />
      </header>

      <section className="flex min-h-0 flex-1 flex-col items-center justify-center gap-8 px-6 text-center">
        <div className="flex max-w-[760px] flex-col gap-5">
          <p className="text-[11px]/[normal] font-semibold uppercase tracking-[1.54px] text-auth-panel-subtitle">
            Enterprise Suite
          </p>
          <h1 className="font-[family-name:var(--font-libre-serif)] text-[40px]/[1.15] text-white sm:text-[64px]/[1.1]">
            A taste of heritage, run with care.
          </h1>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button asChild className="h-12 rounded-lg bg-white px-7 text-[15px] text-identity hover:bg-white/90" size="lg">
            <Link href="/login">
              Get Started
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
          <Button
            asChild
            className="h-12 rounded-lg border border-white/70 bg-transparent px-7 text-[15px] text-white hover:bg-white/10"
            size="lg"
          >
            <a href={CAREERS_URL}>Join our growing family</a>
          </Button>
        </div>
      </section>

      <footer className="px-6 pb-8 text-center text-xs/[normal] text-auth-panel-copyright sm:pb-11">
        © 2026 Bren Raphael&apos;s
      </footer>
    </main>
  );
}

import Image from "next/image";

// The team photos that crossfade behind the brand panel and the home page (`.brand-slide` in
// app/globals.css: 18s cycle, 6s each). The negative delays start every photo mid-cycle so the
// first one shows at once.
const SLIDES = [
  { src: "/images/brand/booth.webp", panel: "object-[55%_center]", wide: "object-[55%_center]", delay: "0s" },
  // Wide frames show only a third of these portrait photos: keep the team's heads in that third.
  { src: "/images/brand/farm-team.webp", panel: "object-[45%_bottom]", wide: "object-[45%_85%]", delay: "-12s" },
  { src: "/images/brand/warehouse-team.webp", panel: "object-[center_70%]", wide: "object-[center_68%]", delay: "-6s" },
] as const;

/** The purple wash laid over the photos so white text on them stays readable. */
export const brandPhotoOverlayClass =
  "bg-[linear-gradient(180deg,rgb(54_26_86/0.6)_0%,rgb(54_26_86/0.85)_55%,rgb(31_15_49/0.96)_100%)]";

/** The crossfading team photos, filling their positioned parent. Decorative only. */
export function BrandPhotoSlides({
  sizes,
  frame,
  className,
}: {
  sizes: string;
  /** "panel" for the tall auth brand panel, "wide" for a full-screen landscape frame. */
  frame: "panel" | "wide";
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={className}>
      {SLIDES.map(({ src, delay, ...positions }, index) => (
        <Image
          key={src}
          src={src}
          alt=""
          fill
          priority={index === 0}
          sizes={sizes}
          className={`brand-slide object-cover ${positions[frame]}`}
          style={{ animationDelay: delay }}
        />
      ))}
    </div>
  );
}

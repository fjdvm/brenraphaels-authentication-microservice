import { Button } from "@/components/ui/button";

/** Figma "btn/Open CRMS": opens the System's destination in a new tab. */
export function OpenSystemLink({ name, url }: { name: string; url: string }) {
  return (
    <Button asChild className="px-3.5 py-[9px]" size="cta" variant="identity">
      <a aria-label={`Open ${name}`} href={url} rel="noopener" target="_blank">
        {/* "OPEN", two spaces, then the arrow, in the lockup subtitle's lettering ("ENTERPRISE SUITE"). */}
        <span className="whitespace-pre text-[11px] font-semibold uppercase tracking-[1.1px]">
          Open
          {"  "}
          <span aria-hidden="true">↗</span>
        </span>
      </a>
    </Button>
  );
}

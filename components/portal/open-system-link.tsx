import { Button } from "@/components/ui/button";

/** Figma "btn/Open CRMS": opens the System's destination in a new tab. */
export function OpenSystemLink({ name, url }: { name: string; url: string }) {
  return (
    <Button asChild className="px-3.5 py-[9px]" size="cta" variant="identity">
      <a href={url} rel="noopener" target="_blank">
        {/* Figma "btn/Open CREOMS": the label, two spaces, then the arrow glyph. */}
        <span className="whitespace-pre">
          Open {name}
          {"  "}
          <span aria-hidden="true">↗</span>
        </span>
      </a>
    </Button>
  );
}

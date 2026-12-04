import { FigmaIcon } from "@/components/ui/figma-icon";
import { cn } from "@/lib/utils/cn";
import { PASSWORD_REQUIREMENTS } from "@/lib/validations/password-policy";

/** Figma's requirement chips under a new password: green with a tick once met, grey until then. */
export function PasswordRequirements({ password }: { password: string }) {
  return (
    <ul aria-label="Password requirements" className="flex w-full flex-wrap gap-1.5 leading-[normal]">
      {PASSWORD_REQUIREMENTS.map(({ label, isMet }) => {
        const met = isMet(password);

        return (
          <li
            className={cn(
              "flex items-center rounded-full py-[3px] text-xs font-medium",
              met ? "gap-[5px] bg-badge-success pr-2.5 pl-[7px] text-badge-success-foreground" : "bg-[#f1f1f3] px-2.5 text-[#52525b]",
            )}
            data-met={met}
            key={label}
          >
            {met ? <FigmaIcon name="check-12-green" /> : null}
            {label}
          </li>
        );
      })}
    </ul>
  );
}

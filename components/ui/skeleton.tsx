"use client"

import { useLoadingWhileMounted } from "@/hooks/use-loading-bar"
import { cn } from "@/lib/utils/cn"

/** A loading placeholder. While any is on screen the top loading bar stays on: the page is still arriving. */
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  useLoadingWhileMounted()
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-accent", className)}
      {...props}
    />
  )
}

export { Skeleton }

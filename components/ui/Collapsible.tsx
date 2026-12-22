"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface CollapsibleProps {
  title: ReactNode;
  description?: string;
  defaultOpen?: boolean;
  headerRight?: ReactNode;
  className?: string;
  children: ReactNode;
  "data-tutorial-id"?: string;
  "data-explain-id"?: string;
}

/**
 * Accessible disclosure section used for Level 2/3 information. The trigger is
 * a native button with aria-expanded/aria-controls, so it works with keyboard
 * and screen readers without extra focus handling.
 */
export function Collapsible({
  title,
  description,
  defaultOpen = false,
  headerRight,
  className,
  children,
  ...dataAttributes
}: CollapsibleProps) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();

  return (
    <section className={cn("min-w-0", className)} {...dataAttributes}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen((value) => !value)}
          className={cn(
            "flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded py-0.5 text-left transition-colors",
            "text-[11px] font-medium text-ink-muted hover:text-ink",
          )}
        >
          <ChevronRight
            aria-hidden="true"
            className={cn(
              "h-3.5 w-3.5 shrink-0 text-ink-faint transition-transform duration-150 motion-reduce:transition-none",
              open && "rotate-90",
            )}
            strokeWidth={1.75}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate">{title}</span>
            {description !== undefined ? (
              <span className="mt-0.5 block text-[10px] font-normal leading-snug text-ink-faint">
                {description}
              </span>
            ) : null}
          </span>
        </button>
        {headerRight !== undefined ? <div className="shrink-0">{headerRight}</div> : null}
      </div>
      {open ? (
        <div id={contentId} className="mt-2">
          {children}
        </div>
      ) : null}
    </section>
  );
}

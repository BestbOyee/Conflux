"use client";

import { Orbit } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { Navigation } from "./Navigation";

interface SidebarProps {
  className?: string;
  /** Called after a navigation link is followed (used to close the mobile drawer). */
  onNavigate?: () => void;
}

export function Sidebar({ className, onNavigate }: SidebarProps) {
  return (
    <aside className={cn("h-full flex-col border-r border-line bg-abyss/95", className)}>
      <div className="flex h-14 shrink-0 items-center gap-2.5 border-b border-line px-4">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-accent/25 bg-accent/[0.08]">
          <Orbit aria-hidden="true" className="h-[18px] w-[18px] text-accent" strokeWidth={1.75} />
        </div>
        <div className="min-w-0">
          <div className="text-[13px] font-semibold leading-tight tracking-[0.22em] text-ink">CONFLUX</div>
          <div className="mt-0.5 truncate text-[10px] text-ink-faint">Space infrastructure lab</div>
        </div>
      </div>

      <div className="cf-scroll-region flex-1 overflow-y-auto py-4">
        <Navigation onNavigate={onNavigate} />
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-line px-4 py-3 font-mono text-[10px] text-ink-faint">
        <span>v0.6.0</span>
        <span>Earth · orbit · ground</span>
      </div>
    </aside>
  );
}

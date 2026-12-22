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
          <div className="text-[13px] font-semibold leading-tight tracking-[0.24em] text-ink">CONFLUX</div>
          <div className="mt-0.5 truncate text-[9px] font-medium uppercase tracking-[0.16em] text-ink-faint">
            Complex Systems Lab
          </div>
        </div>
      </div>

      <div className="cf-scroll-region flex-1 overflow-y-auto py-4">
        <Navigation onNavigate={onNavigate} />
        <div className="mx-5 mt-5 border-t border-line pt-3">
          <div className="px-0.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
            How to read the scene
          </div>
          <ul className="mt-2 space-y-1.5 px-0.5 text-[10px] leading-snug text-ink-muted">
            <li><span className="font-mono text-ink-faint">●</span> Solid links are active in the network graph.</li>
            <li><span className="font-mono text-danger">✕</span> Failed links stay visible but carry no data.</li>
            <li><span className="font-mono text-ink-faint">◇</span> Diamonds mark ground stations; dimmed means offline.</li>
          </ul>
        </div>
      </div>

      <div className="shrink-0 space-y-3 border-t border-line p-4">
        <div className="rounded-lg border border-line bg-panel/60 p-3">
          <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_6px_rgba(56,189,248,0.7)]"
            />
            Active environment
          </div>
          <div className="mt-2 text-[12px] font-medium leading-tight text-ink">Space Infrastructure</div>
          <div className="mt-1 text-[10px] leading-relaxed text-ink-faint">Earth · orbits · ground segment</div>
        </div>
        <div className="flex items-center justify-between px-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-ink-faint">
          <span>Phase 6 · Experience</span>
          <span>v0.6.0</span>
        </div>
      </div>
    </aside>
  );
}

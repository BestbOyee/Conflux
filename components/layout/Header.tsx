"use client";

import { Menu } from "lucide-react";
import { usePathname } from "next/navigation";
import { useSimulationClock } from "@/hooks/useSimulationClock";
import { formatSpeedMultiplier, formatUtcTimestamp } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useInterfaceStore } from "@/store/interfaceStore";

const ROUTE_TITLES: Record<string, { section: string; title: string; shortTitle: string }> = {
  "/simulation": { section: "Space Infrastructure", title: "Simulation Workspace", shortTitle: "Simulation" },
  "/experiments": { section: "Space Infrastructure", title: "Scenario Lab", shortTitle: "Scenario Lab" },
  "/analytics": { section: "Space Infrastructure", title: "Analytics", shortTitle: "Analytics" },
};

export function Header() {
  const pathname = usePathname();
  const clockState = useSimulationClock();
  const setSidebarOpen = useInterfaceStore((state) => state.setSidebarOpen);

  const route = ROUTE_TITLES[pathname] ?? { section: "CONFLUX", title: "Workspace", shortTitle: "Workspace" };
  const statusLabel = clockState.running
    ? `Running · ${formatSpeedMultiplier(clockState.speedMultiplier)}`
    : clockState.timeSeconds > 0
      ? "Paused"
      : "Standby";

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-abyss/90 px-3 backdrop-blur sm:px-4">
      <button
        type="button"
        onClick={() => setSidebarOpen(true)}
        aria-label="Open navigation"
        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:bg-white/[0.04] hover:text-ink lg:hidden"
      >
        <Menu aria-hidden="true" className="h-4 w-4" />
      </button>

      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[9px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
          <span className="hidden sm:inline">{route.section}</span>
          <span aria-hidden="true" className="hidden text-line-strong sm:inline">
            /
          </span>
          <span className="text-accent/80">Mission console</span>
        </div>
        <h1 className="truncate text-[13px] font-semibold leading-tight text-ink sm:text-sm">
          <span className="sm:hidden">{route.shortTitle}</span>
          <span className="hidden sm:inline">{route.title}</span>
        </h1>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-2">
        <div className="hidden items-center gap-1.5 rounded-md border border-line bg-panel/50 px-2.5 py-1.5 md:flex">
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-faint">Phase 4</span>
          <span aria-hidden="true" className="h-1 w-1 rounded-full bg-line-strong" />
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">Disruptions &amp; cascades</span>
        </div>

        <div
          className="flex items-center gap-2 rounded-md border border-line bg-panel/60 px-2.5 py-1.5 sm:gap-2.5 sm:px-3"
          aria-label="Simulation clock"
        >
          <span
            aria-hidden="true"
            className={cn(
              "h-1.5 w-1.5 shrink-0 rounded-full",
              clockState.running
                ? "animate-pulse bg-signal"
                : clockState.timeSeconds > 0
                  ? "bg-warn"
                  : "bg-ink-faint",
            )}
          />
          <span className="font-mono text-[11px] leading-none tabular-nums text-ink">
            {formatUtcTimestamp(clockState.epochUnixSeconds + clockState.timeSeconds)}
          </span>
          <span className="hidden text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-faint lg:inline">
            {statusLabel}
          </span>
        </div>
      </div>
    </header>
  );
}

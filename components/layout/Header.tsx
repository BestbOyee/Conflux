"use client";

import { CircleHelp, Menu, RotateCcw, ScanSearch } from "lucide-react";
import { usePathname } from "next/navigation";
import { useSimulationClock } from "@/hooks/useSimulationClock";
import { formatSpeedMultiplier, formatUtcTimestamp } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useInterfaceStore } from "@/store/interfaceStore";

const ROUTE_TITLES: Record<string, { title: string; shortTitle: string }> = {
  "/": { title: "CONFLUX", shortTitle: "CONFLUX" },
  "/simulation": { title: "Simulation", shortTitle: "Simulation" },
  "/engineering": { title: "Engineering", shortTitle: "Engineering" },
  "/intelligence": { title: "Intelligence", shortTitle: "Intelligence" },
  "/explore": { title: "Explore", shortTitle: "Explore" },
  "/experiments": { title: "Explore · Experiments", shortTitle: "Experiments" },
  "/analytics": { title: "Intelligence · Analysis", shortTitle: "Analysis" },
  "/design": { title: "Engineering · Infrastructure Designer", shortTitle: "Designer" },
  "/operations": { title: "Engineering · Mission and Operations Planner", shortTitle: "Planner" },
  "/real-world": { title: "Explore · Real-World Space", shortTitle: "Real-World" },
  "/sustainability": { title: "Explore · Space Sustainability", shortTitle: "Sustainability" },
  "/autonomy": { title: "Intelligence · Autonomous Systems", shortTitle: "Autonomy" },
  "/academy": { title: "Explore · CONFLUX Academy", shortTitle: "Academy" },
};

export function Header() {
  const pathname = usePathname();
  const clockState = useSimulationClock();
  const setSidebarOpen = useInterfaceStore((state) => state.setSidebarOpen);
  const workspaceMode = useInterfaceStore((state) => state.workspaceMode);
  const reopenOnboarding = useInterfaceStore((state) => state.reopenOnboarding);
  const whatAmILookingAtOpen = useInterfaceStore((state) => state.whatAmILookingAtOpen);
  const toggleWhatAmILookingAt = useInterfaceStore((state) => state.toggleWhatAmILookingAt);
  const requestViewReset = useInterfaceStore((state) => state.requestViewReset);
  const baseRoute =
    ROUTE_TITLES[pathname] ?? { title: "Workspace", shortTitle: "Workspace" };
  const route =
    pathname === "/analytics" && workspaceMode === "optimization"
      ? { title: "Engineering · Optimization Laboratory", shortTitle: "Optimization" }
      : baseRoute;

  const statusLabel = clockState.running
    ? `Running · ${formatSpeedMultiplier(clockState.speedMultiplier)}`
    : clockState.timeSeconds > 0
      ? "Paused"
      : "Standby";

  return (
    <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-abyss/95 px-3 sm:px-4">
      <button
        type="button"
        onClick={() => setSidebarOpen(true)}
        aria-label="Open navigation"
        className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:bg-white/[0.04] hover:text-ink lg:hidden"
      >
        <Menu aria-hidden="true" className="h-4 w-4" />
      </button>

      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold leading-tight text-ink sm:text-[15px]">
            <span className="sm:hidden">{route.shortTitle}</span>
            <span className="hidden sm:inline">{route.title}</span>
          </h1>
        </div>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={toggleWhatAmILookingAt}
          aria-label="What am I looking at?"
          aria-pressed={whatAmILookingAtOpen}
          title="What am I looking at?"
          data-explain-id="what-am-i-looking-at"
          className={cn(
            "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-[11px] font-medium transition-colors sm:px-2.5",
            whatAmILookingAtOpen
              ? "border-accent/45 bg-accent/10 text-accent-strong"
              : "border-line text-ink-muted hover:bg-white/[0.04] hover:text-ink",
          )}
        >
          <ScanSearch aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="hidden xl:inline">What am I looking at?</span>
        </button>

        <button
          type="button"
          onClick={() => reopenOnboarding()}
          aria-label="Open welcome guide"
          title="Welcome guide"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:bg-white/[0.04] hover:text-ink"
        >
          <CircleHelp aria-hidden="true" className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={requestViewReset}
          aria-label="Reset camera view"
          title="Reset camera view"
          className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:bg-white/[0.04] hover:text-ink"
        >
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
        </button>

        <div
          data-explain-id="header-clock"
          className="flex items-center gap-1.5 rounded-md border border-line px-2 py-1.5 sm:gap-2 sm:px-2.5"
          aria-label={`Simulation clock: ${statusLabel}`}
          title={`${statusLabel} · ${formatUtcTimestamp(clockState.epochUnixSeconds + clockState.timeSeconds)}`}
        >
          <span
            aria-hidden="true"
            className={cn(
              "h-1.5 w-1.5 shrink-0 rounded-full",
              clockState.running
                ? "bg-signal"
                : clockState.timeSeconds > 0
                  ? "bg-warn"
                  : "bg-ink-faint",
            )}
          />
          <span className="hidden font-mono text-[10px] leading-none tabular-nums text-ink-muted sm:inline">
            {formatUtcTimestamp(clockState.epochUnixSeconds + clockState.timeSeconds)}
          </span>
          <span className="font-mono text-[10px] leading-none text-ink-muted sm:hidden">
            {clockState.running ? formatSpeedMultiplier(clockState.speedMultiplier) : clockState.timeSeconds > 0 ? "Paused" : "Ready"}
          </span>
        </div>
      </div>
    </header>
  );
}

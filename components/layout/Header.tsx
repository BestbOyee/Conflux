"use client";

import { CircleHelp, Menu, ScanSearch } from "lucide-react";
import { usePathname } from "next/navigation";
import { useSimulationClock } from "@/hooks/useSimulationClock";
import { formatSpeedMultiplier, formatUtcTimestamp } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useInterfaceStore } from "@/store/interfaceStore";

const ROUTE_TITLES: Record<string, { section: string; title: string; shortTitle: string }> = {
  "/simulation": { section: "Workspace", title: "Simulation Workspace", shortTitle: "Simulation" },
  "/experiments": { section: "Workspace", title: "Guided Experiments", shortTitle: "Experiments" },
  "/analytics": { section: "Workspace", title: "Resilience Analysis", shortTitle: "Analysis" },
  "/academy": { section: "Learn", title: "CONFLUX Academy", shortTitle: "Academy" },
};

export function Header() {
  const pathname = usePathname();
  const clockState = useSimulationClock();
  const setSidebarOpen = useInterfaceStore((state) => state.setSidebarOpen);
  const workspaceMode = useInterfaceStore((state) => state.workspaceMode);
  const reopenOnboarding = useInterfaceStore((state) => state.reopenOnboarding);
  const whatAmILookingAtOpen = useInterfaceStore((state) => state.whatAmILookingAtOpen);
  const toggleWhatAmILookingAt = useInterfaceStore((state) => state.toggleWhatAmILookingAt);

  const baseRoute =
    ROUTE_TITLES[pathname] ?? { section: "CONFLUX", title: "Workspace", shortTitle: "Workspace" };
  const route =
    pathname === "/experiments" || pathname === "/academy"
      ? baseRoute
      : workspaceMode === "infrastructure" && pathname === "/simulation"
        ? { section: "Workspace", title: "Infrastructure Workspace", shortTitle: "Infrastructure" }
        : workspaceMode === "optimization" && pathname === "/analytics"
          ? { section: "Workspace", title: "Optimization Workspace", shortTitle: "Optimization" }
          : baseRoute;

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

      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={toggleWhatAmILookingAt}
          aria-label="What am I looking at?"
          aria-pressed={whatAmILookingAtOpen}
          title="What am I looking at?"
          data-explain-id="what-am-i-looking-at"
          className={cn(
            "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-[10px] font-medium transition-colors sm:px-2.5",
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

        <div
          data-explain-id="header-clock"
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
          <span className="font-mono text-[10px] leading-none tabular-nums text-ink sm:text-[11px]">
            {formatUtcTimestamp(clockState.epochUnixSeconds + clockState.timeSeconds)}
          </span>
          <span className="hidden text-[9px] font-semibold uppercase tracking-[0.14em] text-ink-faint md:inline">
            {statusLabel}
          </span>
        </div>
      </div>
    </header>
  );
}

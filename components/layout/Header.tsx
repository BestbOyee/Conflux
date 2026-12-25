"use client";

import { CircleHelp, Menu, RotateCcw, ScanSearch } from "lucide-react";
import { usePathname } from "next/navigation";
import { useSimulationClock } from "@/hooks/useSimulationClock";
import { formatSpeedMultiplier, formatUtcTimestamp } from "@/lib/format/time";
import { cn } from "@/lib/utils/cn";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";

const ROUTE_TITLES: Record<string, { title: string; shortTitle: string }> = {
  "/simulation": { title: "Simulation", shortTitle: "Simulation" },
  "/experiments": { title: "Experiments", shortTitle: "Experiments" },
  "/analytics": { title: "Analysis", shortTitle: "Analysis" },
  "/intelligence": { title: "Infrastructure Intelligence", shortTitle: "Intelligence" },
  "/design": { title: "Engineering Design Laboratory", shortTitle: "Design Lab" },
  "/operations": { title: "Operations Control", shortTitle: "Operations" },
  "/real-world": { title: "Real-World Space", shortTitle: "Real-World" },
  "/sustainability": { title: "Space Sustainability", shortTitle: "Sustainability" },
  "/autonomy": { title: "Autonomous Systems", shortTitle: "Autonomy" },
  "/academy": { title: "CONFLUX Academy", shortTitle: "Academy" },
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
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const activeLinkCount = useSimulationStore(
    (state) => state.simulationState.metrics?.activeLinks ?? 0,
  );
  const showSimulationStatus = pathname === "/simulation";

  const baseRoute =
    ROUTE_TITLES[pathname] ?? { title: "Workspace", shortTitle: "Workspace" };
  const route =
    pathname === "/simulation" && workspaceMode === "infrastructure"
      ? { title: "Infrastructure", shortTitle: "Infrastructure" }
      : pathname === "/analytics" && workspaceMode === "optimization"
        ? { title: "Optimization", shortTitle: "Optimization" }
        : pathname === "/analytics"
          ? { title: "Analysis", shortTitle: "Analysis" }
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
        {showSimulationStatus ? (
          <div
            className="mx-auto hidden min-w-0 items-center gap-2 rounded-md border border-line/80 bg-void/40 px-2.5 py-1 text-[10px] text-ink-muted md:flex"
            title={`${activeScenario.name} · ${activeLinkCount} active links`}
            aria-label={`Scenario: ${activeScenario.name}. Active links: ${activeLinkCount}.`}
          >
            <span className="min-w-0 truncate font-medium">{activeScenario.name}</span>
            <span aria-hidden="true" className="h-3 w-px shrink-0 bg-line" />
            <span className="shrink-0">
              Active links:{" "}
              <span className="font-mono tabular-nums text-ink">{activeLinkCount}</span>
            </span>
          </div>
        ) : null}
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

        {showSimulationStatus ? (
          <button
            type="button"
            onClick={requestViewReset}
            aria-label="Reset camera view"
            title="Reset camera view"
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:bg-white/[0.04] hover:text-ink"
          >
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
          </button>
        ) : null}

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

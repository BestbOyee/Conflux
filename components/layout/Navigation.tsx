"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartNoAxesCombined,
  FlaskConical,
  GraduationCap,
  Orbit,
  Satellite,
  SlidersHorizontal,
  type LucideIcon,
} from "lucide-react";
import type { WorkspaceMode } from "@/types/interface";
import { cn } from "@/lib/utils/cn";
import { useAnalyticsStore } from "@/store/analyticsStore";
import { useInterfaceStore } from "@/store/interfaceStore";

interface NavItem {
  mode: WorkspaceMode;
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
}

const NAV_ITEMS: readonly NavItem[] = [
  {
    mode: "simulation",
    href: "/simulation",
    label: "Simulation",
    description: "3D environment & controls",
    icon: Orbit,
  },
  {
    mode: "infrastructure",
    href: "/simulation",
    label: "Infrastructure",
    description: "Satellites, stations & network",
    icon: Satellite,
  },
  {
    mode: "experiments",
    href: "/experiments",
    label: "Experiments",
    description: "Guided scenarios",
    icon: FlaskConical,
  },
  {
    mode: "analysis",
    href: "/analytics",
    label: "Analysis",
    description: "Resilience, bottlenecks, compare",
    icon: ChartNoAxesCombined,
  },
  {
    mode: "optimization",
    href: "/analytics",
    label: "Optimization",
    description: "Objectives, constraints, designs",
    icon: SlidersHorizontal,
  },
];

interface NavigationProps {
  onNavigate?: () => void;
}

export function Navigation({ onNavigate }: NavigationProps) {
  const pathname = usePathname();
  const workspaceMode = useInterfaceStore((state) => state.workspaceMode);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const setAnalyticsTab = useAnalyticsStore((state) => state.setActiveTab);
  const analyticsTab = useAnalyticsStore((state) => state.activeTab);

  const effectiveMode = (item: NavItem): boolean => {
    if (item.mode === "experiments") {
      return pathname === "/experiments" || pathname.startsWith("/experiments/");
    }
    if (item.mode === "simulation" || item.mode === "infrastructure") {
      if (pathname !== "/simulation") return false;
      if (workspaceMode === "infrastructure" || workspaceMode === "simulation") {
        return workspaceMode === item.mode;
      }
      return item.mode === "simulation";
    }
    if (pathname !== "/analytics") return false;
    if (workspaceMode === "optimization" || workspaceMode === "analysis") {
      return workspaceMode === item.mode;
    }
    return item.mode === "analysis";
  };

  const handleActivate = (item: NavItem): void => {
    setWorkspaceMode(item.mode);
    if (item.mode === "simulation") {
      setInspectorTab("inspect");
    } else if (item.mode === "infrastructure") {
      setInspectorTab("manage");
    } else if (item.mode === "optimization") {
      if (analyticsTab !== "optimize" && analyticsTab !== "design") {
        setAnalyticsTab("optimize");
      }
    } else if (item.mode === "analysis") {
      if (analyticsTab === "optimize" || analyticsTab === "design") {
        setAnalyticsTab("overview");
      }
    }
  };

  const onAcademy = pathname === "/academy" || pathname.startsWith("/academy/");

  return (
    <nav aria-label="Primary workspace modes" data-explain-id="navigation" className="flex flex-col gap-0.5 px-3">
      <div className="px-2 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-faint">
        Workspace
      </div>
      {NAV_ITEMS.map((item) => {
        const isActive = effectiveMode(item);
        const Icon = item.icon;
        return (
          <Link
            key={item.mode}
            href={item.href}
            data-tutorial-id={`nav-${item.mode}`}
            data-explain-id="navigation"
            onClick={() => {
              handleActivate(item);
              onNavigate?.();
            }}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 transition-colors",
              isActive
                ? "bg-accent/[0.09] text-accent-strong"
                : "text-ink-muted hover:bg-white/[0.035] hover:text-ink",
            )}
          >
            {isActive ? (
              <span
                aria-hidden="true"
                className="absolute -left-3 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-r-full bg-accent"
              />
            ) : null}
            <Icon
              aria-hidden="true"
              className={cn(
                "h-4 w-4 shrink-0",
                isActive ? "text-accent" : "text-ink-faint group-hover:text-ink-muted",
              )}
              strokeWidth={1.75}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-medium leading-tight">
                {item.label}
              </span>
              <span
                className={cn(
                  "mt-0.5 block truncate text-[9px] leading-tight",
                  isActive ? "text-accent/70" : "text-ink-faint",
                )}
              >
                {item.description}
              </span>
            </span>
          </Link>
        );
      })}

      <div className="mt-4 border-t border-line pt-3">
        <div className="px-2 pb-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-faint">
          Learn
        </div>
        <Link
          href="/academy"
          data-tutorial-id="nav-academy"
          data-explain-id="academy-catalog"
          onClick={() => onNavigate?.()}
          aria-current={onAcademy ? "page" : undefined}
          className={cn(
            "group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 transition-colors",
            onAcademy
              ? "bg-accent/[0.09] text-accent-strong"
              : "text-ink-muted hover:bg-white/[0.035] hover:text-ink",
          )}
        >
          {onAcademy ? (
            <span
              aria-hidden="true"
              className="absolute -left-3 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-r-full bg-accent"
            />
          ) : null}
          <GraduationCap
            aria-hidden="true"
            className={cn(
              "h-4 w-4 shrink-0",
              onAcademy ? "text-accent" : "text-ink-faint group-hover:text-ink-muted",
            )}
            strokeWidth={1.75}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12px] font-medium leading-tight">
              CONFLUX Academy
            </span>
            <span
              className={cn(
                "mt-0.5 block truncate text-[9px] leading-tight",
                onAcademy ? "text-accent/70" : "text-ink-faint",
              )}
            >
              5 guided missions & concepts
            </span>
          </span>
        </Link>
      </div>
    </nav>
  );
}

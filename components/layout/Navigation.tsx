"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  ChartNoAxesCombined,
  DraftingCompass,
  RadioTower,
  FlaskConical,
  GraduationCap,
  Globe2,
  Leaf,
  Orbit,
  Radar,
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
  icon: LucideIcon;
}

const NAV_ITEMS: readonly NavItem[] = [
  { mode: "simulation", href: "/simulation", label: "Simulation", icon: Orbit },
  { mode: "infrastructure", href: "/simulation", label: "Infrastructure", icon: Satellite },
  { mode: "experiments", href: "/experiments", label: "Experiments", icon: FlaskConical },
  { mode: "operations", href: "/operations", label: "Operations Control", icon: RadioTower },
  { mode: "analysis", href: "/analytics", label: "Analysis", icon: ChartNoAxesCombined },
  { mode: "optimization", href: "/analytics", label: "Optimization", icon: SlidersHorizontal },
  { mode: "intelligence", href: "/intelligence", label: "Intelligence", icon: Radar },
  { mode: "design", href: "/design", label: "Design Lab", icon: DraftingCompass },
  { mode: "real-world", href: "/real-world", label: "Real-World Space", icon: Globe2 },
  { mode: "sustainability", href: "/sustainability", label: "Space Sustainability", icon: Leaf },
  { mode: "autonomy", href: "/autonomy", label: "Autonomous Systems", icon: Bot },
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

  const effectiveMode = (item: NavItem): boolean => {
    if (item.mode === "experiments") {
      return pathname === "/experiments" || pathname.startsWith("/experiments/");
    }
    if (item.mode === "operations") {
      return pathname === "/operations" || pathname.startsWith("/operations/");
    }
    if (item.mode === "intelligence") {
      return pathname === "/intelligence" || pathname.startsWith("/intelligence/");
    }
    if (item.mode === "design") {
      return pathname === "/design" || pathname.startsWith("/design/");
    }
    if (item.mode === "real-world") {
      return pathname === "/real-world" || pathname.startsWith("/real-world/");
    }
    if (item.mode === "sustainability") {
      return pathname === "/sustainability" || pathname.startsWith("/sustainability/");
    }
    if (item.mode === "autonomy") {
      return pathname === "/autonomy" || pathname.startsWith("/autonomy/");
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
      setAnalyticsTab("optimize");
    } else if (item.mode === "analysis") {
      setAnalyticsTab("overview");
    }
  };

  const onAcademy = pathname === "/academy" || pathname.startsWith("/academy/");

  return (
    <nav aria-label="Primary workspace modes" data-explain-id="navigation" className="flex flex-col gap-1 px-3">
      <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
        Workspaces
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
              "group relative flex min-h-9 items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors",
              isActive
                ? "bg-accent/[0.09] font-medium text-accent-strong"
                : "text-ink-muted hover:bg-white/[0.04] hover:text-ink",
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
            <span className="truncate">{item.label}</span>
          </Link>
        );
      })}

      <div className="mt-4 border-t border-line pt-3">
        <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
          Learn
        </div>
        <Link
          href="/academy"
          data-tutorial-id="nav-academy"
          data-explain-id="academy-catalog"
          onClick={() => onNavigate?.()}
          aria-current={onAcademy ? "page" : undefined}
          className={cn(
            "group relative flex min-h-9 items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors",
            onAcademy
              ? "bg-accent/[0.09] font-medium text-accent-strong"
              : "text-ink-muted hover:bg-white/[0.04] hover:text-ink",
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
          <span className="min-w-0 flex-1 truncate">CONFLUX Academy</span>
        </Link>
      </div>
    </nav>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, DraftingCompass, Orbit, Radar, type LucideIcon } from "lucide-react";
import type { WorkspaceMode } from "@/types/interface";
import {
  PRIMARY_NAV_ENTRIES,
  defaultWorkspaceModeForEnvironment,
  environmentForPathname,
  type EnvironmentId,
} from "@/lib/navigation/environments";
import { cn } from "@/lib/utils/cn";
import { useInterfaceStore } from "@/store/interfaceStore";

const ENVIRONMENT_ICONS: Record<EnvironmentId, LucideIcon> = {
  simulation: Orbit,
  engineering: DraftingCompass,
  intelligence: Radar,
  explore: Compass,
};

interface NavigationProps {
  onNavigate?: () => void;
}

/**
 * Unified primary navigation: exactly four environments.
 * Internal tools live in each environment's contextual sub-navigation so the
 * sidebar stays compact on desktop and mobile.
 */
export function Navigation({ onNavigate }: NavigationProps) {
  const pathname = usePathname();
  const workspaceMode = useInterfaceStore((state) => state.workspaceMode);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const activeEnvironment = environmentForPathname(pathname, workspaceMode);

  const handleActivate = (environment: EnvironmentId): void => {
    const mode: WorkspaceMode = defaultWorkspaceModeForEnvironment(environment);
    setWorkspaceMode(mode);
  };

  return (
    <nav
      aria-label="Primary environments"
      data-explain-id="navigation"
      className="flex flex-col gap-1 px-3"
    >
      <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
        Environments
      </div>
      {PRIMARY_NAV_ENTRIES.map((entry) => {
        const isActive = activeEnvironment === entry.id;
        const Icon = ENVIRONMENT_ICONS[entry.id];
        return (
          <Link
            key={entry.id}
            href={entry.href}
            data-tutorial-id={`nav-${entry.id}`}
            data-explain-id="navigation"
            onClick={() => {
              handleActivate(entry.id);
              onNavigate?.();
            }}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "group relative flex min-h-10 items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors",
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
            <span className="truncate">{entry.label}</span>
          </Link>
        );
      })}

      <p className="mt-4 border-t border-line px-2.5 pt-3 text-[9px] leading-relaxed text-ink-faint">
        Each environment has its own contextual tools. Simulation state, selections, and saved work are shared
        across all four.
      </p>
    </nav>
  );
}

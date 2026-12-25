"use client";

import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils/cn";

export interface EnvironmentSubNavItem<TId extends string> {
  id: TId;
  label: string;
  shortLabel?: string;
  description?: string;
  icon: LucideIcon;
  tutorialId?: string;
}

interface EnvironmentSubNavProps<TId extends string> {
  label: string;
  items: readonly EnvironmentSubNavItem<TId>[];
  activeId: TId;
  onChange: (id: TId) => void;
}

/** Compact contextual sub-navigation for internal tools of one environment. */
export function EnvironmentSubNav<TId extends string>({
  label,
  items,
  activeId,
  onChange,
}: EnvironmentSubNavProps<TId>) {
  return (
    <nav
      aria-label={label}
      className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-line bg-abyss/95 px-2 py-1.5 sm:px-3"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            data-tutorial-id={item.tutorialId}
            aria-pressed={active}
            title={item.description}
            onClick={() => onChange(item.id)}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-[11px] transition-colors",
              active
                ? "bg-accent/[0.12] font-medium text-accent-strong"
                : "text-ink-muted hover:bg-white/[0.04] hover:text-ink",
            )}
          >
            <Icon
              aria-hidden="true"
              className={cn("h-3.5 w-3.5 shrink-0", active ? "text-accent" : "text-ink-faint")}
              strokeWidth={1.75}
            />
            <span className="hidden sm:inline">{item.label}</span>
            <span className="sm:hidden">{item.shortLabel ?? item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

interface EnvironmentLayoutProps {
  children: React.ReactNode;
  subNav: React.ReactNode;
  srHeading?: string;
}

/** Shared frame for consolidated environments: contextual sub-nav plus the active tool. */
export function EnvironmentLayout({ children, subNav, srHeading }: EnvironmentLayoutProps) {
  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden" aria-label={srHeading}>
      {srHeading !== undefined ? <h1 className="sr-only">{srHeading}</h1> : null}
      {subNav}
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

/** Update one query parameter without a Next.js navigation or state reset. */
export function replaceQueryParam(key: string, value: string | null): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (value === null || value.length === 0) {
    url.searchParams.delete(key);
  } else {
    url.searchParams.set(key, value);
  }
  const next = `${url.pathname}${url.search}`;
  if (next !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(window.history.state, "", next);
  }
}

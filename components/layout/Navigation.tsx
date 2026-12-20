"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesCombined, FlaskConical, Orbit, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils/cn";

interface NavItem {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
  planned?: boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: "/simulation", label: "Simulation", description: "Orbital workspace", icon: Orbit },
  {
    href: "/experiments",
    label: "Scenario Lab",
    description: "Guided experiments",
    icon: FlaskConical,
    planned: true,
  },
  {
    href: "/analytics",
    label: "Analytics",
    description: "Metrics & resilience",
    icon: ChartNoAxesCombined,
    planned: true,
  },
];

interface NavigationProps {
  onNavigate?: () => void;
}

export function Navigation({ onNavigate }: NavigationProps) {
  const pathname = usePathname();

  return (
    <nav aria-label="Primary" className="flex flex-col gap-0.5 px-3">
      <div className="px-2 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-[0.2em] text-ink-faint">
        Workspace
      </div>
      {NAV_ITEMS.map((item) => {
        const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "group relative flex items-center gap-3 rounded-md px-2.5 py-2 transition-colors",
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
              <span className="block truncate text-[13px] font-medium leading-tight">{item.label}</span>
              <span
                className={cn(
                  "mt-0.5 block truncate text-[10px] leading-tight",
                  isActive ? "text-accent/70" : "text-ink-faint",
                )}
              >
                {item.description}
              </span>
            </span>
            {item.planned ? (
              <span className="rounded border border-line px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-[0.12em] text-ink-faint">
                Soon
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

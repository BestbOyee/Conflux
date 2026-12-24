"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";
import type {
  CatalogDataMode,
  DataFreshness,
  RealWorldDataLabel,
} from "@/types/realWorld";

export function DataLabelBadge({ label, className }: { label: RealWorldDataLabel; className?: string }) {
  const tone =
    label === "REAL DATA"
      ? "border-signal/45 bg-signal/10 text-signal"
      : label === "CALCULATED"
        ? "border-sky-400/45 bg-sky-400/10 text-sky-200"
        : label === "SIMULATED"
          ? "border-violet-400/45 bg-violet-400/10 text-violet-200"
          : "border-amber-400/45 bg-amber-400/10 text-amber-200";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.08em]",
        tone,
        className,
      )}
    >
      {label}
    </span>
  );
}

export function FreshnessBadge({ status }: { status: DataFreshness }) {
  const tone =
    status === "current"
      ? "cf-badge cf-badge-operational"
      : status === "aging"
        ? "cf-badge cf-badge-degraded"
        : status === "unavailable"
          ? "cf-badge cf-badge-inactive"
          : "cf-badge cf-badge-failed";
  const label =
    status === "current" ? "Current" : status === "aging" ? "Aging" : status === "stale" ? "Stale" : "Unavailable";
  return <span className={tone}>{label}</span>;
}

export function deliveryLabel(mode: CatalogDataMode | null): string {
  switch (mode) {
    case "fresh":
      return "Freshly retrieved";
    case "cached":
      return "Cached (not fresh)";
    case "imported":
      return "Local TLE import";
    case "bundled-fallback":
    default:
      return "Bundled offline snapshot (not live)";
  }
}

export function SectionCard({
  title,
  subtitle,
  right,
  children,
  className,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("cf-panel min-w-0 p-3", className)}>
      <div className="mb-2 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[12px] font-semibold tracking-tight text-ink">{title}</h3>
          {subtitle !== undefined ? (
            <p className="mt-0.5 text-[10px] leading-relaxed text-ink-faint">{subtitle}</p>
          ) : null}
        </div>
        {right !== undefined ? <div className="shrink-0">{right}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function InlineNotice({
  tone = "info",
  children,
}: {
  tone?: "info" | "good" | "warn" | "danger";
  children: ReactNode;
}) {
  const toneClass =
    tone === "good"
      ? "border-signal/35 bg-signal/[0.06] text-ink-muted"
      : tone === "warn"
        ? "border-warn/35 bg-warn/[0.06] text-ink-muted"
        : tone === "danger"
          ? "border-danger/35 bg-danger/[0.06] text-ink-muted"
          : "border-line bg-void/35 text-ink-muted";
  return (
    <p className={cn("rounded-md border px-2.5 py-2 text-[10px] leading-relaxed", toneClass)}>{children}</p>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-md border border-dashed border-line px-3 py-3 text-[10px] leading-relaxed text-ink-faint">
      {children}
    </p>
  );
}

export function formatUtc(unixSeconds: number): string {
  if (!Number.isFinite(unixSeconds)) return "—";
  const date = new Date(unixSeconds * 1_000);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC");
}

export function formatUtcShort(unixSeconds: number): string {
  if (!Number.isFinite(unixSeconds)) return "—";
  const date = new Date(unixSeconds * 1_000);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toISOString().slice(0, 16).replace("T", " ");
}

export function formatKm(meters: number, digits = 0): string {
  if (!Number.isFinite(meters)) return "—";
  return `${(meters / 1_000).toLocaleString("en-US", { maximumFractionDigits: digits })} km`;
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function formatPercentFraction(fraction: number | null | undefined, digits = 1): string {
  if (fraction === null || fraction === undefined || !Number.isFinite(fraction)) return "—";
  return `${(fraction * 100).toFixed(digits)}%`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const remaining = total % 60;
  if (minutes >= 60) {
    const hours = Math.floor(minutes / 60);
    return `${hours} h ${(minutes % 60).toString().padStart(2, "0")} min`;
  }
  return `${minutes} min ${remaining.toString().padStart(2, "0")} s`;
}

export function formatAge(seconds: number): string {
  if (!Number.isFinite(seconds)) return "—";
  if (seconds < 3_600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 86_400) return `${(seconds / 3_600).toFixed(1)} h`;
  return `${(seconds / 86_400).toFixed(1)} days`;
}

export function formatSpeed(speed: number): string {
  if (speed >= 3_600) return `${(speed / 3_600).toFixed(speed % 3_600 === 0 ? 0 : 1)} h/s`;
  if (speed >= 60) return `${(speed / 60).toFixed(speed % 60 === 0 ? 0 : 1)} min/s`;
  return `${speed}×`;
}

export function smallInputClass(): string {
  return "h-7 w-full rounded border border-line bg-void/50 px-2 text-[10px] text-ink outline-none transition-colors focus:border-accent/60";
}

export function smallButtonClass(active = false): string {
  return cn(
    "inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded border px-2 text-[10px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45",
    active
      ? "border-accent/50 bg-accent/15 text-accent-strong"
      : "border-line text-ink-muted hover:border-line-strong hover:text-ink",
  );
}

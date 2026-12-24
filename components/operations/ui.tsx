"use client";

import { cn } from "@/lib/utils/cn";
import { formatElapsedSeconds, formatTimelineValue } from "@/lib/format/time";

export function simClock(seconds: number): string {
  return formatElapsedSeconds(seconds);
}

export function simDuration(seconds: number): string {
  return formatTimelineValue(seconds);
}

export function formatPercent(fraction: number, digits = 1): string {
  if (!Number.isFinite(fraction)) return "—";
  return `${(Math.max(0, Math.min(1, fraction)) * 100).toFixed(digits)}%`;
}

export function formatMbps(value: number, digits = 0): string {
  return `${value.toFixed(digits)} Mbps`;
}

export function formatHours(seconds: number): string {
  return `${(seconds / 3_600).toFixed(2)} h`;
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
  right?: React.ReactNode;
  children: React.ReactNode;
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

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const className =
    normalized === "operational" || normalized === "completed" || normalized === "active"
      ? "cf-badge cf-badge-operational"
      : normalized === "degraded" || normalized === "scheduled" || normalized === "warning"
        ? "cf-badge cf-badge-degraded"
        : normalized === "failed" || normalized === "critical" || normalized === "offline"
          ? "cf-badge cf-badge-failed"
          : "cf-badge cf-badge-inactive";
  return <span className={className}>{status}</span>;
}

export function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-md border border-dashed border-line px-3 py-2.5 text-[10px] leading-relaxed text-ink-faint">
      {children}
    </p>
  );
}

export function InlineNotice({
  tone = "info",
  children,
}: {
  tone?: "info" | "good" | "warn" | "danger";
  children: React.ReactNode;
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
    <p className={cn("rounded-md border px-2.5 py-2 text-[10px] leading-relaxed", toneClass)}>
      {children}
    </p>
  );
}

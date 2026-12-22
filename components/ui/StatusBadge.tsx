"use client";

import type { OperationalStatus } from "@/types/space";
import { cn } from "@/lib/utils/cn";

export const STATUS_LABELS: Record<OperationalStatus, string> = {
  operational: "Operational",
  degraded: "Degraded",
  offline: "Offline",
};

export const STATUS_CLASSES: Record<OperationalStatus, string> = {
  operational: "cf-badge-operational",
  degraded: "cf-badge-degraded",
  offline: "cf-badge-failed",
};

export const STATUS_MARKERS: Record<OperationalStatus, string> = {
  operational: "●",
  degraded: "◐",
  offline: "✕",
};

/** Status is never communicated by color alone: each badge carries a symbol and label. */
export function StatusBadge({
  status,
  className,
}: {
  status: OperationalStatus;
  className?: string;
}) {
  return (
    <span className={cn("cf-badge shrink-0", STATUS_CLASSES[status], className)}>
      <span aria-hidden="true">{STATUS_MARKERS[status]}</span>
      {STATUS_LABELS[status]}
    </span>
  );
}

export function LinkStatusBadge({ status }: { status: "active" | "inactive" | "failed" }) {
  const label = status === "active" ? "Active" : status === "failed" ? "Failed" : "Inactive";
  const className =
    status === "active"
      ? "cf-badge-operational"
      : status === "failed"
        ? "cf-badge-failed"
        : "cf-badge-inactive";
  const marker = status === "active" ? "●" : status === "failed" ? "✕" : "○";
  return (
    <span className={cn("cf-badge shrink-0", className)}>
      <span aria-hidden="true">{marker}</span>
      {label}
    </span>
  );
}

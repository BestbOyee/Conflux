/**
 * Display-only formatting helpers for the analytics workspace.
 */

import type { CSSProperties } from "react";
import { formatMegabitsPerSecond, formatPercent } from "@/lib/format/geo";
import type { NodeKind } from "@/types/network";

export function formatFraction(fraction: number | null, digits = 1): string {
  return fraction === null ? "Not measurable" : formatPercent(fraction, digits);
}

export function formatScore(score: number | null): string {
  return score === null ? "Not measurable" : score.toFixed(1);
}

export function formatSigned(value: number | null, digits = 1): string {
  if (value === null) return "—";
  const rounded = Number(value.toFixed(digits));
  return `${rounded > 0 ? "+" : ""}${rounded}`;
}

export function formatCost(value: number): string {
  return `${value.toLocaleString("en-US", { maximumFractionDigits: 1 })} sim`;
}

export function formatMbps(value: number | null): string {
  return value === null ? "Not measurable" : formatMegabitsPerSecond(value);
}

export function formatNodeKey(key: string): string {
  return key.replace("satellite:", "Sat ").replace("ground-station:", "Station ");
}

export function highlightCss(color: string): CSSProperties {
  return { borderColor: color, color };
}

export function nodeKeyFor(kind: NodeKind, id: string): string {
  return `${kind}:${id}`;
}

"use client";

import { ArrowRight, CheckCircle2, FlaskConical, ShieldAlert } from "lucide-react";
import type { TestedInterventionOutcome } from "@/types/operations";
import { InlineNotice, formatMbps, formatPercent, simClock } from "./ui";

/**
 * Clearly separates current measured values, tested isolated outcomes, and
 * untested estimates. Never presents an untested result as a guaranteed one.
 */
export function InterventionOutcomeCard({
  outcome,
  onApply,
  applyDisabled = false,
}: {
  outcome: TestedInterventionOutcome;
  onApply?: () => void;
  applyDisabled?: boolean;
}) {
  const supported = outcome.supported;
  return (
    <div className="rounded-md border border-line bg-void/35 p-2.5 text-[10px]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="cf-badge cf-badge-selected">
          <FlaskConical aria-hidden="true" className="h-3 w-3" />
          Tested outcome (isolated)
        </span>
        <span className="cf-badge cf-badge-inactive">not the active run</span>
        <span className="ml-auto font-mono text-[9px] tabular-nums text-ink-faint">
          at {simClock(outcome.testedAtSimSeconds)}
        </span>
      </div>
      {supported ? (
        <div className="mt-2">
          <div className="mb-1.5 flex items-center gap-1.5 text-signal">
            <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{outcome.summary}</span>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <ComparisonCell
              label="Demand served"
              before={formatPercent(outcome.before.demandServedFraction)}
              after={formatPercent(outcome.after.demandServedFraction)}
              delta={outcome.delta.demandServedFraction >= 0 ? `+${(outcome.delta.demandServedFraction * 100).toFixed(1)} pp` : `${(outcome.delta.demandServedFraction * 100).toFixed(1)} pp`}
            />
            <ComparisonCell
              label="Network availability"
              before={formatPercent(outcome.before.networkAvailabilityFraction)}
              after={formatPercent(outcome.after.networkAvailabilityFraction)}
              delta={outcome.delta.networkAvailabilityFraction >= 0 ? `+${(outcome.delta.networkAvailabilityFraction * 100).toFixed(1)} pp` : `${(outcome.delta.networkAvailabilityFraction * 100).toFixed(1)} pp`}
            />
            <ComparisonCell
              label="Unserved demand"
              before={formatMbps(outcome.before.unservedDemandMbps)}
              after={formatMbps(outcome.after.unservedDemandMbps)}
              delta={`${outcome.delta.unservedDemandMbps >= 0 ? "+" : ""}${outcome.delta.unservedDemandMbps.toFixed(0)} Mbps`}
            />
            <ComparisonCell
              label="Allocated demand"
              before={formatMbps(outcome.before.allocatedDemandMbps)}
              after={formatMbps(outcome.after.allocatedDemandMbps)}
              delta={`${outcome.delta.allocatedDemandMbps >= 0 ? "+" : ""}${outcome.delta.allocatedDemandMbps.toFixed(0)} Mbps`}
            />
          </div>
          <div className="mt-2 grid gap-1 text-[9px] leading-relaxed text-ink-faint sm:grid-cols-2">
            <div>
              <span className="font-semibold uppercase tracking-[0.08em] text-ink-faint">Current measured (before)</span>
              <div>
                {outcome.before.activeLinks} active links · {outcome.before.operationalSatellites} operational satellites ·{" "}
                {outcome.before.operationalGroundStations} stations
              </div>
            </div>
            <div>
              <span className="font-semibold uppercase tracking-[0.08em] text-ink-faint">Tested result (after)</span>
              <div>
                {outcome.after.activeLinks} active links · {outcome.after.operationalSatellites} operational satellites ·{" "}
                {outcome.after.operationalGroundStations} stations
              </div>
            </div>
          </div>
          <details className="mt-1.5">
            <summary className="cursor-pointer text-[9px] text-ink-muted hover:text-ink">Test assumptions & limitations</summary>
            <ul className="mt-1 list-disc pl-4 text-[9px] leading-relaxed text-ink-faint">
              {outcome.assumptions.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        </div>
      ) : (
        <div className="mt-2">
          <div className="flex items-start gap-1.5 text-warn">
            <ShieldAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{outcome.summary}</span>
          </div>
          <details className="mt-1.5">
            <summary className="cursor-pointer text-[9px] text-ink-muted hover:text-ink">Why the test could not be applied</summary>
            <ul className="mt-1 list-disc pl-4 text-[9px] leading-relaxed text-ink-faint">
              {outcome.assumptions.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        </div>
      )}
      {onApply !== undefined && supported ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onApply}
            disabled={applyDisabled}
            className="cf-btn cf-btn-primary h-7 text-[10px] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Apply tested intervention to active simulation
          </button>
          <span className="text-[9px] text-ink-faint">
            Only this button changes the active run; applying uses the same event path as other operations actions.
          </span>
        </div>
      ) : null}
    </div>
  );
}

function ComparisonCell({
  label,
  before,
  after,
  delta,
}: {
  label: string;
  before: string;
  after: string;
  delta: string;
}) {
  return (
    <div className="rounded border border-line/70 bg-panel/40 px-2 py-1.5">
      <div className="text-[9px] uppercase tracking-[0.06em] text-ink-faint">{label}</div>
      <div className="mt-0.5 flex flex-wrap items-center gap-1 font-mono text-[10px] tabular-nums text-ink">
        <span>{before}</span>
        <ArrowRight aria-hidden="true" className="h-3 w-3 text-ink-faint" />
        <span>{after}</span>
      </div>
      <div className="mt-0.5 text-[9px] text-accent-strong">{delta}</div>
    </div>
  );
}

export function PredictedNote({ children }: { children: React.ReactNode }) {
  return (
    <InlineNotice tone="info">
      <span className="font-semibold uppercase tracking-[0.08em] text-ink-faint">Predicted / not tested · </span>
      {children}
    </InlineNotice>
  );
}

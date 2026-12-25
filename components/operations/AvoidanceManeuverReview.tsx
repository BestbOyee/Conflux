"use client";

import Link from "next/link";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { buildOperationalResourceSummary } from "@/lib/operations/resources/ResourceManager";
import { useSimulationStore } from "@/store/simulationStore";
import { useSustainabilityStore } from "@/store/sustainabilityStore";
import { EmptyNote, SectionCard } from "./ui";

function formatDistance(meters: number | null | undefined): string {
  if (meters === null || meters === undefined || !Number.isFinite(meters)) return "n/a";
  return meters >= 1_000 ? `${(meters / 1_000).toFixed(2)} km` : `${meters.toFixed(0)} m`;
}

function formatUtc(unixSeconds: number): string {
  return new Date(unixSeconds * 1_000).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

/**
 * Operations Control integration for Phase 13. Shows the latest isolated
 * Collision Avoidance Laboratory evaluation next to the active operational
 * budget constraints. It never changes the active simulation or operations
 * schedule; linking to an operational repositioning event remains an explicit
 * user action in Assets/Schedule.
 */
export function AvoidanceManeuverReview() {
  const state = useSimulationStore((store) => store.simulationState);
  const operations = state.operations ?? null;
  const evaluation = useSustainabilityStore((store) => store.maneuverEvaluation);
  const savedCount = useSustainabilityStore((store) => store.savedManeuverProposals.length);
  const resourceSummary = buildOperationalResourceSummary(state);
  const budget = resourceSummary.costs;
  const remainingBudget = operations
    ? Math.max(0, operations.budget.totalUnits - operations.budget.spentUnits)
    : null;

  return (
    <SectionCard
      title="Avoidance maneuver review (isolated sustainability simulation)"
      subtitle="Inspect how a hypothetical avoidance maneuver evaluated in Space Sustainability changes modeled separation and orbit geometry, alongside the active operations budget constraints where available. The two resource unit systems are separate and are not automatically exchanged or booked."
      right={
        <Link
          href="/sustainability"
          onClick={() => useSustainabilityStore.getState().setActiveTab("avoidance")}
          className="cf-btn h-7 text-[10px]"
        >
          <ShieldCheck aria-hidden="true" className="h-3 w-3" /> Open Avoidance Laboratory
          <ArrowRight aria-hidden="true" className="h-3 w-3" />
        </Link>
      }
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-md border border-line/70 bg-panel-inset px-2.5 py-2 text-[10px]">
          <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">
            Operational resource constraints (active scenario)
          </div>
          {operations !== null ? (
            <ul className="mt-1 space-y-0.5 text-[9px] leading-relaxed text-ink-muted">
              <li>
                Budget remaining:{" "}
                <span className="font-mono text-ink">
                  {remainingBudget === null ? "n/a" : `${remainingBudget.toFixed(0)} units`}
                </span>{" "}
                of {operations.budget.totalUnits.toFixed(0)} relative units.
              </li>
              <li>
                Scheduled maintenance: <span className="font-mono">{budget.maintenancePerStartedHourUnits}</span>{" "}
                units per started hour · repositioning:{" "}
                <span className="font-mono">{budget.repositioningUnits}</span> units per event · upgrade:{" "}
                <span className="font-mono">{budget.upgradePerMbpsUnits}</span> units per Mbps.
              </li>
              <li>
                Planned repositioning events are explicit simulations in the Operations Schedule/Assets flow; this
                panel does not enqueue or apply one.
              </li>
            </ul>
          ) : (
            <EmptyNote>
              No active operations state is available in the current scenario. Open Operations Control in a scenario
              with operations enabled to see budget constraints here.
            </EmptyNote>
          )}
        </div>

        <div className="rounded-md border border-line/70 bg-panel-inset px-2.5 py-2 text-[10px]">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">
              Latest isolated maneuver evaluation
            </span>
            {evaluation !== null ? (
              <span className="cf-badge cf-badge-inactive">
                {evaluation.status === "evaluated" ? "SIMULATED · evaluated" : "SIMULATED · rejected"}
              </span>
            ) : null}
          </div>
          {evaluation === null ? (
            <div className="mt-1 text-[9px] leading-relaxed text-ink-faint">
              No maneuver has been evaluated in this session. Select a conjunction in the Avoidance Laboratory,
              configure an impulsive RTN Δv or element adjustment, and evaluate it to inspect separation change,
              approximate Δv, assumed propellant cost, and geometric coverage tradeoffs here. {savedCount} saved
              proposal(s).
            </div>
          ) : evaluation.status === "evaluated" ? (
            <ul className="mt-1 space-y-0.5 text-[9px] leading-relaxed text-ink-muted">
              <li>
                Target: <span className="font-medium text-ink">{evaluation.targetObjectName}</span> vs{" "}
                {evaluation.otherObjectName} · {evaluation.config.maneuverType}
              </li>
              <li>
                Δv magnitude: <span className="font-mono text-ink">{evaluation.deltaVMagnitudeMps.toFixed(2)} m/s</span>{" "}
                at {formatUtc(evaluation.config.maneuverTimeUnixSeconds)}
              </li>
              <li>
                Miss distance: {formatDistance(evaluation.baselineClosestApproach?.separationMeters)} →{" "}
                <span className="font-mono text-ink">
                  {formatDistance(evaluation.modifiedClosestApproach?.separationMeters)}
                </span>{" "}
                (Δ{" "}
                {evaluation.missDistanceChangeMeters === null
                  ? "n/a"
                  : `${evaluation.missDistanceChangeMeters >= 0 ? "+" : ""}${formatDistance(evaluation.missDistanceChangeMeters)}`}
                )
              </li>
              <li>
                ASSUMED propellant estimate (not a real resource booking):{" "}
                {evaluation.resource.estimatedPropellantMassKg === null
                  ? "not modeled (mass/Isp unavailable or maneuver unsupported)"
                  : `${evaluation.resource.estimatedPropellantMassKg.toFixed(2)} kg at ${evaluation.resource.assumedWetMassKg.toFixed(0)} kg wet mass, Isp ${evaluation.resource.assumedSpecificImpulseSeconds.toFixed(0)} s`}
              </li>
              <li>
                Mission tradeoffs: semi-major axis{" "}
                {evaluation.missionImpact.semiMajorAxisChangeMeters === null
                  ? "n/a"
                  : `${(evaluation.missionImpact.semiMajorAxisChangeMeters / 1_000).toFixed(1)} km`}
                , period{" "}
                {evaluation.missionImpact.periodChangeSeconds === null
                  ? "n/a"
                  : `${evaluation.missionImpact.periodChangeSeconds.toFixed(1)} s`}
                ; {evaluation.missionImpact.note}
              </li>
              <li>
                Delta-v budget status:{" "}
                {evaluation.resource.withinOperationalBudget === null
                  ? "no user operational Δv budget set"
                  : evaluation.resource.withinOperationalBudget
                    ? "within the configured Δv budget"
                    : "exceeds the configured Δv budget"}
                . Catalog modified: {evaluation.catalogModified ? "true" : "false"}.
              </li>
            </ul>
          ) : (
            <div className="mt-1 text-[9px] leading-relaxed text-danger">
              Rejected: {evaluation.rejectionReason ?? evaluation.validation.errors.join(" ")}
            </div>
          )}
        </div>
      </div>

      <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
        Unit note: operational budget units, Δv in m/s, and the sustainability model&apos;s relative resource units
        are distinct accounting systems. Connecting them here is informational; an operational repositioning event
        would still require a separate explicit scheduling action and its own simplified orbit model in Operations
        Control.
      </p>
    </SectionCard>
  );
}

"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Crosshair, FlaskConical, Info, ShieldAlert, X } from "lucide-react";
import { buildOperationalDecisionSupport } from "@/lib/operations/decision-support/OperationalRecommendations";
import { describeIntervention } from "@/lib/operations/decision-support/InterventionEvaluator";
import { cn } from "@/lib/utils/cn";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useOperationsStore } from "@/store/operationsStore";
import { useSimulationStore } from "@/store/simulationStore";
import { useTutorialStore } from "@/store/tutorialStore";
import type { OperationsRecommendation, OperationsWarning, WarningSeverity } from "@/types/operations";
import { InterventionOutcomeCard, PredictedNote } from "./InterventionOutcomeCard";
import { EmptyNote, SectionCard, formatPercent, simClock } from "./ui";

const SEVERITY_STYLES: Record<WarningSeverity, { badge: string; border: string; color: string }> = {
  critical: { badge: "cf-badge cf-badge-failed", border: "border-danger/40", color: "#f87171" },
  warning: { badge: "cf-badge cf-badge-degraded", border: "border-warn/40", color: "#fbbf24" },
  info: { badge: "cf-badge cf-badge-selected", border: "border-accent/35", color: "#38bdf8" },
};

function SeverityIcon({ severity }: { severity: WarningSeverity }) {
  if (severity === "critical") return <ShieldAlert aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-danger" />;
  if (severity === "warning") return <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-warn" />;
  return <Info aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-accent-strong" />;
}

export function SupportPanel() {
  const state = useSimulationStore((s) => s.simulationState);
  const testIntervention = useOperationsStore((s) => s.testIntervention);
  const applyIntervention = useOperationsStore((s) => s.applyIntervention);
  const testedOutcomes = useOperationsStore((s) => s.testedOutcomes);
  const setAnalysisHighlight = useInterfaceStore((s) => s.setAnalysisHighlight);
  const clearAnalysisVisuals = useInterfaceStore((s) => s.clearAnalysisVisuals);
  const notify = useFeedbackStore((s) => s.notify);

  const [selectedWarningId, setSelectedWarningId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const support = useMemo(() => buildOperationalDecisionSupport(state), [state]);
  const warnings = support.warnings;
  const recommendations = support.recommendations;
  const selectedWarning = warnings.find((warning) => warning.id === selectedWarningId) ?? null;

  const highlightWarning = (warning: OperationsWarning): void => {
    setSelectedWarningId(warning.id);
    setAnalysisHighlight({
      label: `${warning.severity.toUpperCase()}: ${warning.title}`,
      color: SEVERITY_STYLES[warning.severity].color,
      nodeKeys: warning.affectedNodeKeys,
      linkIds: warning.affectedLinkIds,
    });
  };

  const severityRank: Record<WarningSeverity, number> = { critical: 0, warning: 1, info: 2 };
  const sortedWarnings = warnings
    .slice()
    .sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || a.id.localeCompare(b.id));
  const recommendationById = new Map(recommendations.map((recommendation) => [recommendation.id, recommendation]));
  const selectedRecommendations = selectedWarning === null
    ? []
    : selectedWarning.recommendationIds
        .map((id) => recommendationById.get(id))
        .filter((entry): entry is OperationsRecommendation => entry !== undefined);

  const handleTest = (recommendation: OperationsRecommendation): void => {
    if (recommendation.intervention === null) return;
    testIntervention(recommendation.intervention);
  };

  const handleApply = (recommendation: OperationsRecommendation): string | null => {
    if (recommendation.intervention === null) return "This recommendation is advisory and has no concrete intervention.";
    const result = applyIntervention(recommendation.intervention);
    if (!result.supported) {
      setFeedback({ ok: false, message: result.reason ?? "Intervention could not be applied." });
      notify({ kind: "warning", message: "Intervention not applied", detail: result.reason ?? undefined });
      return result.reason ?? "Intervention could not be applied.";
    }
    const message = `Applied: ${describeIntervention(recommendation.intervention)}. Inspect updated metrics and the 3D view.`;
    setFeedback({ ok: true, message });
    useTutorialStore.getState().recordAction("respond-warning");
    notify({ kind: "success", message: "Intervention applied", detail: message });
    return null;
  };

  return (
    <div className="flex flex-col gap-3">
      <SectionCard
        title="Operational warnings"
        subtitle={`Deterministic rules over current state at ${simClock(support.generatedAtSimSeconds)}. Warnings never change the simulation.`}
        right={<span className="cf-badge">{warnings.length} active</span>}
      >
        {sortedWarnings.length === 0 ? (
          <EmptyNote>
            No warnings match the current conditions. Warnings appear for low power reserve, ground-station redundancy or
            maintenance risk, link capacity above 80% or 95%, unserved demand, disconnected demand, mission risk, and
            budget use above 80%. To create a resource warning for testing, schedule a demand increase or station
            maintenance in Schedule and advance simulated time.
          </EmptyNote>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {sortedWarnings.map((warning) => {
              const selected = selectedWarningId === warning.id;
              const styles = SEVERITY_STYLES[warning.severity];
              return (
                <li key={warning.id}>
                  <button
                    type="button"
                    onClick={() => highlightWarning(warning)}
                    className={cn(
                      "w-full cursor-pointer rounded-md border px-2.5 py-2 text-left text-[10px] transition-colors",
                      selected ? "border-accent/50 bg-accent/[0.07]" : `border-line bg-void/25 hover:border-line-strong`,
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <SeverityIcon severity={warning.severity} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={styles.badge}>{warning.severity}</span>
                          <span className="cf-badge cf-badge-inactive">{warning.category}</span>
                          <span className="font-medium text-ink">{warning.title}</span>
                        </div>
                        <p className="mt-1 leading-relaxed text-ink-muted">{warning.summary}</p>
                        <p className="mt-0.5 text-[9px] text-ink-faint">
                          Target: {warning.targetKind}:{warning.targetId} ·{" "}
                          {warning.affectedNodeKeys.length + warning.affectedLinkIds.length} highlighted object(s)
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {warnings.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="text-[9px] text-ink-faint">
              Selecting a warning highlights affected satellites, stations, and links in the 3D viewport.
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedWarningId(null);
                clearAnalysisVisuals();
              }}
              className="cf-btn h-7 text-[10px]"
            >
              <X aria-hidden="true" className="h-3 w-3" />
              Clear highlight
            </button>
          </div>
        ) : null}
      </SectionCard>

      {selectedWarning !== null ? (
        <SectionCard
          title="Warning details"
          subtitle="Cause, supporting data, consequences, and suggested interventions."
          right={
            <button
              type="button"
              onClick={() => {
                setAnalysisHighlight({
                  label: selectedWarning.title,
                  color: SEVERITY_STYLES[selectedWarning.severity].color,
                  nodeKeys: selectedWarning.affectedNodeKeys,
                  linkIds: selectedWarning.affectedLinkIds,
                });
              }}
              className="cf-btn h-7 text-[10px]"
            >
              <Crosshair aria-hidden="true" className="h-3 w-3" />
              Highlight in 3D
            </button>
          }
        >
          <div className="text-[10px]">
            <div className="font-medium text-ink">{selectedWarning.title}</div>
            <p className="mt-1 text-ink-muted">
              <span className="font-semibold">Cause:</span> {selectedWarning.cause}
            </p>
            {selectedWarning.supportingData.length > 0 ? (
              <dl className="mt-2 grid gap-1 sm:grid-cols-2">
                {selectedWarning.supportingData.map((datum) => (
                  <div key={`${datum.label}-${datum.value}`} className="flex items-baseline justify-between gap-2 rounded border border-line/70 px-2 py-1">
                    <dt className="text-ink-faint">{datum.label}</dt>
                    <dd className="font-mono text-[9px] tabular-nums text-ink">{datum.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
            {selectedWarning.consequences.length > 0 ? (
              <div className="mt-2">
                <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Potential consequences</div>
                <ul className="mt-1 list-disc pl-4 leading-relaxed text-ink-muted">
                  {selectedWarning.consequences.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {selectedWarning.suggestedInterventions.length > 0 ? (
              <div className="mt-2">
                <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Suggested interventions</div>
                <ul className="mt-1 list-disc pl-4 leading-relaxed text-ink-muted">
                  {selectedWarning.suggestedInterventions.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p className="mt-2 text-[9px] text-ink-faint">
              Affected objects: {selectedWarning.affectedNodeKeys.join(", ") || "none"}
              {selectedWarning.affectedLinkIds.length > 0 ? ` · links ${selectedWarning.affectedLinkIds.join(", ")}` : ""}
            </p>
            {selectedRecommendations.length > 0 ? (
              <div className="mt-2">
                <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">Linked recommendations</div>
                <p className="mt-0.5 text-ink-muted">
                  {selectedRecommendations.map((recommendation) => recommendation.title).join("; ")}
                </p>
              </div>
            ) : null}
          </div>
        </SectionCard>
      ) : null}

      {feedback !== null ? (
        <p
          className={cn(
            "rounded-md border px-2.5 py-2 text-[10px]",
            feedback.ok
              ? "border-signal/35 bg-signal/[0.06] text-ink-muted"
              : "border-danger/35 bg-danger/[0.06] text-ink-muted",
          )}
        >
          {feedback.message}
        </p>
      ) : null}

      <SectionCard
        title="Recommendations"
        subtitle="Generated from deterministic rules and current simulation data. Nothing applies automatically."
        right={<span className="cf-badge">{recommendations.length} proposals</span>}
      >
        {recommendations.length === 0 ? (
          <EmptyNote>
            No interventions are proposed while there are no warnings. Periodic conditions are measured at the current
            simulated time; time does not advance during an isolated test.
          </EmptyNote>
        ) : (
          <ul className="flex flex-col gap-2">
            {recommendations.map((recommendation) => {
              const intervention = recommendation.intervention;
              const tested =
                intervention === null ? undefined : testedOutcomes[JSON.stringify(intervention)];
              return (
                <li key={recommendation.id} className="rounded-md border border-line bg-void/25 p-2.5 text-[10px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={SEVERITY_STYLES[recommendation.severity].badge}>{recommendation.severity}</span>
                    <span className="font-medium text-ink">{recommendation.title}</span>
                  </div>
                  <p className="mt-1 leading-relaxed text-ink-muted">{recommendation.rationale}</p>
                  {recommendation.evidence.length > 0 ? (
                    <details className="mt-1.5">
                      <summary className="cursor-pointer text-[9px] text-ink-muted hover:text-ink">
                        Supporting evidence ({recommendation.evidence.length})
                      </summary>
                      <dl className="mt-1 grid gap-1 sm:grid-cols-2">
                        {recommendation.evidence.map((datum) => (
                          <div key={`${datum.label}-${datum.value}`} className="flex items-baseline justify-between gap-2 rounded border border-line/70 px-2 py-1">
                            <dt className="text-ink-faint">{datum.label}</dt>
                            <dd className="font-mono text-[9px] tabular-nums text-ink">{datum.value}</dd>
                          </div>
                        ))}
                      </dl>
                    </details>
                  ) : null}
                  <div className="mt-2">
                    {intervention !== null ? (
                      <>
                        <div className="mb-1.5">
                          <PredictedNote>
                            Expected effect: {recommendation.desiredEffect} Intervention:{" "}
                            {recommendation.interventionSummary}. Test it in isolation to replace this prediction with a
                            measured outcome; test does not advance simulated time.
                          </PredictedNote>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleTest(recommendation)}
                            className="cf-btn h-7 text-[10px]"
                          >
                            <FlaskConical aria-hidden="true" className="h-3 w-3" />
                            {tested === undefined ? "Test in isolation" : "Re-test in isolation"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApply(recommendation)}
                            className="cf-btn h-7 text-[10px]"
                          >
                            Apply to active run
                          </button>
                        </div>
                        {tested !== undefined ? (
                          <div className="mt-2">
                            <InterventionOutcomeCard
                              outcome={tested}
                              onApply={() => {
                                handleApply(recommendation);
                              }}
                              applyDisabled={!tested.supported}
                            />
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <p className="text-[9px] text-ink-faint">
                        Advisory only: {recommendation.desiredEffect}
                      </p>
                    )}
                  </div>
                  {recommendation.warningIds.length > 0 ? (
                    <p className="mt-1.5 text-[9px] text-ink-faint">
                      Linked warnings: {recommendation.warningIds.join(", ")}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      <SectionCard title="How to read decision support" subtitle="Measured, tested, and predicted are different.">
        <ul className="list-disc pl-4 text-[10px] leading-relaxed text-ink-muted">
          <li>
            <span className="font-semibold text-ink">Current measured:</span> values read directly from the active
            simulation state ({formatPercent(state.metrics?.averageLinkUtilization ?? 0)} average link utilization now).
          </li>
          <li>
            <span className="font-semibold text-ink">Tested outcome:</span> the result of running an intervention on a
            cloned SpaceSimulationEngine at the same simulated time. It does not mutate the active run and does not
            include future events or orbital motion.
          </li>
          <li>
            <span className="font-semibold text-ink">Predicted / not tested:</span> a rule-based expectation such as a
            desired effect. It is not a guarantee.
          </li>
        </ul>
      </SectionCard>
    </div>
  );
}

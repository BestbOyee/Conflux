"use client";

import { useMemo } from "react";
import { Award, CheckCircle2, Circle, Flag, Lightbulb, Play } from "lucide-react";
import {
  DESIGN_CHALLENGES,
  getDesignChallenge,
} from "@/lib/simulation/design/designChallenges";
import { designFingerprint } from "@/lib/simulation/design/designConfig";
import { useDesignStore } from "@/store/designStore";
import type { DesignChallengeId, EngineeringDesign } from "@/types/design";
import { Badge, SectionCard } from "./ui";
import { cn } from "@/lib/utils/cn";

interface DesignChallengePanelProps {
  design: EngineeringDesign;
  onStartChallenge: (challengeId: DesignChallengeId) => void;
}

function difficultyTone(difficulty: string): "good" | "info" | "warn" {
  if (difficulty === "Starter") return "good";
  if (difficulty === "Intermediate") return "info";
  return "warn";
}

export function DesignChallengePanel({ design, onStartChallenge }: DesignChallengePanelProps) {
  const evaluationReport = useDesignStore((state) => state.evaluationReport);
  const storedChallengeEvaluations = useDesignStore((state) => state.challengeEvaluations);
  const activeChallenge =
    design.challengeId !== null ? getDesignChallenge(design.challengeId) : null;
  const activeEvaluation = useMemo(() => {
    if (activeChallenge === null || design.challengeId === null) return null;
    if (
      evaluationReport !== null &&
      evaluationReport.designId === design.id &&
      evaluationReport.fingerprint === designFingerprint(design)
    ) {
      return activeChallenge.evaluate(evaluationReport);
    }
    return storedChallengeEvaluations[design.challengeId] ?? null;
  }, [activeChallenge, design, evaluationReport, storedChallengeEvaluations]);
  const stale =
    activeEvaluation !== null && activeEvaluation.evaluatedAtFingerprint !== designFingerprint(design);

  return (
    <SectionCard
      title="Engineering design challenges"
      description="Four hands-on objectives with fixed starting conditions, explicit constraints, measurable evaluation criteria, hints, completion conditions, and post-challenge explanations. Challenge criteria are checked against the challenge definitions, not against editable fields."
      explainId="design-challenges"
    >
      {activeChallenge !== null && design.challengeId !== null ? (
        <div className="mb-3 rounded-lg border border-accent/30 bg-accent/[0.045] p-3" data-explain-id="design-active-challenge">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <Flag aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
                <h4 className="text-[12px] font-semibold text-ink">{activeChallenge.name}</h4>
                <Badge tone={difficultyTone(activeChallenge.difficulty)}>{activeChallenge.difficulty}</Badge>
                <Badge>~{activeChallenge.estimatedMinutes} min</Badge>
              </div>
              <p className="mt-1 max-w-3xl text-[10px] leading-relaxed text-ink-muted">{activeChallenge.objective}</p>
            </div>
            {activeEvaluation !== null ? (
              <Badge tone={activeEvaluation.complete ? "good" : stale ? "warn" : "neutral"}>
                {activeEvaluation.complete ? "Challenge complete" : `${activeEvaluation.metCount}/${activeEvaluation.totalCount} criteria met`}
              </Badge>
            ) : (
              <Badge>Not evaluated yet</Badge>
            )}
          </div>

          {activeEvaluation !== null ? (
            <>
              {stale ? (
                <div className="mt-2 rounded border border-warn/35 bg-warn/[0.07] px-2.5 py-1.5 text-[10px] text-warn">
                  This challenge result belongs to an earlier version of the design. Run evaluation again to update the criteria.
                </div>
              ) : null}
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[520px] border-collapse text-left text-[10px]">
                  <thead>
                    <tr className="border-b border-line text-[9px] uppercase tracking-wide text-ink-faint">
                      <th className="py-1 pr-2 font-medium">Criterion</th>
                      <th className="py-1 pr-2 font-medium">Actual</th>
                      <th className="py-1 pr-2 font-medium">Target</th>
                      <th className="py-1 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeEvaluation.criteria.map((entry) => (
                      <tr key={entry.id} className="border-b border-line/50 align-top last:border-b-0">
                        <td className="py-1.5 pr-2">
                          <div className="font-medium text-ink">{entry.label}</div>
                          <div className="mt-0.5 text-[9px] leading-snug text-ink-faint">{entry.detail}</div>
                        </td>
                        <td className="py-1.5 pr-2 font-mono text-ink-muted">{entry.actual ?? "n/a"}</td>
                        <td className="py-1.5 pr-2 font-mono text-ink-faint">{entry.target ?? "n/a"}</td>
                        <td className="py-1.5">
                          <span className={cn("inline-flex items-center gap-1", entry.met ? "text-signal" : "text-ink-faint")}>
                            {entry.met ? <CheckCircle2 aria-hidden="true" className="h-3 w-3" /> : <Circle aria-hidden="true" className="h-3 w-3" />}
                            {entry.met ? "Met" : "Not met"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="mt-2 rounded border border-line/60 bg-panel-inset px-2.5 py-2 text-[10px] text-ink-muted">
              Run an evaluation in Stage 4 to measure the challenge criteria. The design started from this
              challenge&apos;s baseline; evaluation never changes the active simulation or your draft.
            </p>
          )}

          {activeEvaluation?.complete ? (
            <div className="mt-2.5 rounded-md border border-signal/30 bg-signal/[0.06] px-2.5 py-2.5" data-explain-id="design-challenge-debrief">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-signal">
                <Award aria-hidden="true" className="h-3.5 w-3.5" /> Post-challenge explanation
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-ink-muted">{activeChallenge.postChallengeExplanation}</p>
            </div>
          ) : null}

          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            <details className="rounded border border-line/60 bg-panel-inset px-2.5 py-1.5 text-[10px] text-ink-muted">
              <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong">Initial conditions and constraints</summary>
              <div className="mt-1.5 space-y-1">
                <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Initial conditions</div>
                <ul className="list-inside list-disc space-y-0.5 leading-relaxed">
                  {activeChallenge.initialConditions.map((entry) => <li key={entry}>{entry}</li>)}
                </ul>
                <div className="pt-1 text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Constraints</div>
                <ul className="list-inside list-disc space-y-0.5 leading-relaxed">
                  {activeChallenge.constraints.map((entry) => <li key={entry}>{entry}</li>)}
                </ul>
              </div>
            </details>
            <details className="rounded border border-line/60 bg-panel-inset px-2.5 py-1.5 text-[10px] text-ink-muted">
              <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong">Evaluation criteria, hints, and completion conditions</summary>
              <div className="mt-1.5 space-y-1">
                <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Evaluation criteria</div>
                <ul className="list-inside list-disc space-y-0.5 leading-relaxed">
                  {activeChallenge.evaluationCriteria.map((entry) => <li key={entry}>{entry}</li>)}
                </ul>
                <div className="flex items-center gap-1 pt-1 text-[9px] font-semibold uppercase tracking-wide text-ink-faint">
                  <Lightbulb aria-hidden="true" className="h-3 w-3" /> Hints
                </div>
                <ul className="list-inside list-disc space-y-0.5 leading-relaxed">
                  {activeChallenge.hints.map((entry) => <li key={entry}>{entry}</li>)}
                </ul>
                <div className="pt-1 text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Completion conditions</div>
                <ul className="list-inside list-disc space-y-0.5 leading-relaxed">
                  {activeChallenge.completionConditions.map((entry) => <li key={entry}>{entry}</li>)}
                </ul>
              </div>
            </details>
          </div>
          <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
            Tip: the Reset to baseline action restores this challenge&apos;s full starting state (budget, constraints, objectives, disruptions, and infrastructure) in the draft. Your saved designs are untouched until you save.
          </p>
        </div>
      ) : null}

      <div className="grid gap-2 sm:grid-cols-2">
        {DESIGN_CHALLENGES.map((challenge) => {
          const isActive = design.challengeId === challenge.id;
          return (
            <div
              key={challenge.id}
              className={cn(
                "rounded-lg border p-2.5",
                isActive ? "border-accent/40 bg-accent/[0.04]" : "border-line/70 bg-panel-inset/60",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-1.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h4 className="text-[11px] font-semibold text-ink">{challenge.name}</h4>
                    <Badge tone={difficultyTone(challenge.difficulty)}>{challenge.difficulty}</Badge>
                  </div>
                  <p className="mt-1 text-[10px] leading-relaxed text-ink-muted">{challenge.objective}</p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onStartChallenge(challenge.id)}
                  className="cf-btn cf-btn-primary h-7 text-[10px]"
                  aria-label={`Start ${challenge.name}`}
                >
                  <Play aria-hidden="true" className="h-3 w-3" />
                  {isActive ? "Restart challenge" : "Start challenge"}
                </button>
                <span className="text-[9px] text-ink-faint">~{challenge.estimatedMinutes} min</span>
              </div>
              <details className="mt-2 text-[10px] text-ink-muted">
                <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong">
                  Details: initial conditions, constraints, criteria, hints, completion, debrief
                </summary>
                <div className="mt-1.5 space-y-1.5">
                  <div>
                    <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Initial conditions</div>
                    <ul className="mt-0.5 list-inside list-disc space-y-0.5 leading-relaxed">
                      {challenge.initialConditions.map((entry) => <li key={entry}>{entry}</li>)}
                    </ul>
                  </div>
                  <div>
                    <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Constraints</div>
                    <ul className="mt-0.5 list-inside list-disc space-y-0.5 leading-relaxed">
                      {challenge.constraints.map((entry) => <li key={entry}>{entry}</li>)}
                    </ul>
                  </div>
                  <div>
                    <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Evaluation criteria</div>
                    <ul className="mt-0.5 list-inside list-disc space-y-0.5 leading-relaxed">
                      {challenge.evaluationCriteria.map((entry) => <li key={entry}>{entry}</li>)}
                    </ul>
                  </div>
                  <div>
                    <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Hints</div>
                    <ul className="mt-0.5 list-inside list-disc space-y-0.5 leading-relaxed">
                      {challenge.hints.map((entry) => <li key={entry}>{entry}</li>)}
                    </ul>
                  </div>
                  <div>
                    <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Completion conditions</div>
                    <ul className="mt-0.5 list-inside list-disc space-y-0.5 leading-relaxed">
                      {challenge.completionConditions.map((entry) => <li key={entry}>{entry}</li>)}
                    </ul>
                  </div>
                  <div className="rounded border border-line/60 bg-abyss/40 px-2 py-1.5">
                    <div className="text-[9px] font-semibold uppercase tracking-wide text-ink-faint">Post-challenge explanation</div>
                    <p className="mt-0.5 leading-relaxed">{challenge.postChallengeExplanation}</p>
                  </div>
                </div>
              </details>
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}

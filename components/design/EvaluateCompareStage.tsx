"use client";

import { useMemo, useState } from "react";
import { ArrowLeftRight, Bot, FileText, GitCompareArrows, Play, Trash2 } from "lucide-react";
import { compareDesignReports } from "@/lib/simulation/design/designComparison";
import type { DesignEvaluationReport, SavedDesignReport } from "@/types/design";
import { DesignComparisonPanel } from "./DesignComparisonPanel";
import { DesignAutonomyPanel } from "./DesignAutonomyPanel";
import { DesignReportView } from "./DesignReportView";
import { Badge, SectionCard } from "./ui";
import { cn } from "@/lib/utils/cn";

interface EvaluateCompareStageProps {
  designName: string;
  report: DesignEvaluationReport | null;
  reportIsCurrent: boolean;
  onRunEvaluation: () => void;
  onSaveReport: () => void;
  savedReports: SavedDesignReport[];
  onRemoveSavedReport: (id: string) => void;
}

type SubTab = "report" | "compare" | "saved" | "autonomy";

function reportOptionLabel(entry: SavedDesignReport): string {
  const when = entry.createdAtIso.replace("T", " ").slice(0, 16);
  return `${entry.designName} · ${entry.report.cost.totalCost.toFixed(0)} units · ${when}`;
}

export function EvaluateCompareStage({
  designName,
  report,
  reportIsCurrent,
  onRunEvaluation,
  onSaveReport,
  savedReports,
  onRemoveSavedReport,
}: EvaluateCompareStageProps) {
  const [tab, setTab] = useState<SubTab>(report !== null ? "report" : savedReports.length >= 2 ? "compare" : "report");
  const [selectedA, setSelectedA] = useState<string>("");
  const [selectedB, setSelectedB] = useState<string>("");

  const sortedReports = useMemo(
    () => [...savedReports].sort((left, right) => right.createdAtIso.localeCompare(left.createdAtIso)),
    [savedReports],
  );

  const ids = useMemo(() => new Set(sortedReports.map((entry) => entry.id)), [sortedReports]);
  const selectedAEff =
    selectedA !== "" && ids.has(selectedA)
      ? selectedA
      : sortedReports[1]?.id ?? sortedReports[0]?.id ?? "";
  const selectedBEff =
    selectedB !== "" && selectedB !== selectedAEff && ids.has(selectedB)
      ? selectedB
      : sortedReports.find((entry) => entry.id !== selectedAEff)?.id ?? sortedReports[0]?.id ?? "";

  const entryA = sortedReports.find((entry) => entry.id === selectedAEff) ?? null;
  const entryB = sortedReports.find((entry) => entry.id === selectedBEff) ?? null;
  const comparison = useMemo(
    () => (entryA !== null && entryB !== null ? compareDesignReports(entryA.report, entryB.report) : null),
    [entryA, entryB],
  );

  const TABS: readonly { id: SubTab; label: string; icon: typeof FileText; badge?: string }[] = [
    { id: "report", label: "Evaluation report", icon: FileText, ...(report !== null ? { badge: reportIsCurrent ? "ready" : "stale" } : {}) },
    { id: "compare", label: "Compare reports", icon: GitCompareArrows, ...(savedReports.length > 0 ? { badge: String(savedReports.length) } : {}) },
    { id: "saved", label: "Saved reports", icon: ArrowLeftRight, ...(savedReports.length > 0 ? { badge: String(savedReports.length) } : {}) },
    { id: "autonomy", label: "Autonomy", icon: Bot },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-line/70 bg-panel/50 p-1" role="tablist" aria-label="Evaluate and compare views">
        {TABS.map((entry) => {
          const Icon = entry.icon;
          const active = tab === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(entry.id)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[10px] transition-colors",
                active
                  ? "border-accent/40 bg-accent/[0.1] text-accent-strong"
                  : "border-transparent text-ink-muted hover:bg-white/[0.035] hover:text-ink",
              )}
            >
              <Icon aria-hidden="true" className="h-3.5 w-3.5" />
              {entry.label}
              {entry.badge !== undefined ? (
                <span className="rounded bg-white/[0.07] px-1 py-0.5 text-[8px] leading-none text-ink-faint">{entry.badge}</span>
              ) : null}
            </button>
          );
        })}
        <span className="ml-auto px-1.5 text-[9px] text-ink-faint">Draft: {designName}</span>
      </div>

      {tab === "report" ? (
        report === null ? (
          <SectionCard title="No evaluation report for this draft" description="Run an isolated evaluation to produce coverage, connectivity, capacity, resilience, disruption results, vulnerability findings, and suggested improvements." explainId="design-evaluate-empty">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={onRunEvaluation} className="cf-btn cf-btn-primary h-8 text-[10px]">
                <Play aria-hidden="true" className="h-3.5 w-3.5" /> Evaluate design
              </button>
              {savedReports.length > 0 ? (
                <button type="button" onClick={() => setTab("compare")} className="cf-btn h-8 text-[10px]">
                  Compare saved reports ({savedReports.length})
                </button>
              ) : null}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
              Reports are tied to the exact design fingerprint and evaluation conditions. Editing the design after evaluation marks the report stale until you evaluate again. Nothing is evaluated automatically from the active simulation.
            </p>
          </SectionCard>
        ) : (
          <DesignReportView
            report={report}
            isCurrent={reportIsCurrent}
            onSaveReport={onSaveReport}
            saveReportDisabled={!reportIsCurrent}
          />
        )
      ) : null}

      {tab === "autonomy" ? <DesignAutonomyPanel /> : null}

      {tab === "saved" ? (
        <SectionCard
          title={`Saved reports (${savedReports.length})`}
          description="Reports persisted in this browser through the design storage envelope. They remain separate from designs and can be compared later."
          explainId="design-saved-reports"
          actions={
            report !== null ? (
              <button type="button" onClick={onSaveReport} disabled={!reportIsCurrent} className="cf-btn cf-btn-primary h-7 text-[10px]">
                Save current report
              </button>
            ) : null
          }
        >
          {sortedReports.length === 0 ? (
            <p className="text-[10px] text-ink-faint">No saved reports yet. Evaluate a design in Stage 4, then save its report here to compare later.</p>
          ) : (
            <ul className="space-y-1.5">
              {sortedReports.map((entry) => (
                <li key={entry.id} className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-line/70 bg-panel-inset px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      <span className="font-medium text-ink">{entry.designName}</span>
                      <Badge tone={entry.report.valid ? "good" : "bad"}>{entry.report.valid ? "valid" : "invalid"}</Badge>
                    </div>
                    <div className="mt-0.5 text-[9px] text-ink-faint">
                      Saved {entry.createdAtIso.replace("T", " ").slice(0, 19)} · cost {entry.report.cost.totalCost.toFixed(0)} units · {entry.report.inventory.satelliteCount} sat · {entry.report.inventory.groundStationCount} GS · {entry.report.disruptions.length} disruption(s)
                    </div>
                    <div className="mt-0.5 font-mono text-[8px] text-ink-faint">fingerprint {entry.report.fingerprint.slice(0, 22)}…</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveSavedReport(entry.id)}
                    className="inline-flex h-6 cursor-pointer items-center gap-1 rounded border border-line px-1.5 text-[9px] text-ink-faint hover:border-danger/40 hover:text-danger"
                    aria-label={`Delete saved report for ${entry.designName}`}
                  >
                    <Trash2 aria-hidden="true" className="h-3 w-3" /> Delete
                  </button>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      ) : null}

      {tab === "compare" ? (
        savedReports.length < 2 ? (
          <SectionCard title="Compare designs" description="Save at least two reports to compare them under their stored evaluation conditions." explainId="design-compare-empty">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => setTab("report")} className="cf-btn h-8 text-[10px]">
                Open current report
              </button>
              {report !== null ? (
                <button type="button" onClick={onSaveReport} disabled={!reportIsCurrent} className="cf-btn cf-btn-primary h-8 text-[10px]">
                  Save current report ({savedReports.length} saved)
                </button>
              ) : null}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
              A typical workflow: save this design and its report, use Duplicate design to create an alternative, edit and evaluate it with the same evaluation settings, save that report, then return here to compare both. Reports store design name, inventory, orbital and network configuration, budget, objectives, results, selected disruptions, and conditions.
            </p>
          </SectionCard>
        ) : (
          <>
            <SectionCard title="Choose two saved reports" description="Comparisons use the stored reports directly. For a like-for-like comparison, evaluate both designs with identical conditions." explainId="design-compare-selectors">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="block">
                  <span className="cf-section-label">Report A (sky)</span>
                  <select
                    aria-label="Report A"
                    value={selectedAEff}
                    onChange={(event) => setSelectedA(event.target.value)}
                    className="cf-input mt-1 h-8 w-full text-[10px]"
                  >
                    {sortedReports.map((entry) => (
                      <option key={entry.id} value={entry.id}>{reportOptionLabel(entry)}</option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className="cf-section-label">Report B (violet)</span>
                  <select
                    aria-label="Report B"
                    value={selectedBEff}
                    onChange={(event) => setSelectedB(event.target.value)}
                    className="cf-input mt-1 h-8 w-full text-[10px]"
                  >
                    {sortedReports.map((entry) => (
                      <option key={entry.id} value={entry.id}>{reportOptionLabel(entry)}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const current = selectedAEff;
                    setSelectedA(selectedBEff);
                    setSelectedB(current);
                  }}
                  className="cf-btn h-7 text-[10px]"
                >
                  <ArrowLeftRight aria-hidden="true" className="h-3 w-3" /> Swap A/B
                </button>
                {selectedAEff === selectedBEff ? (
                  <span className="self-center text-[9px] text-warn">Select two different reports to see a comparison.</span>
                ) : null}
              </div>
            </SectionCard>
            {entryA !== null && entryB !== null && selectedAEff !== selectedBEff && comparison !== null ? (
              <DesignComparisonPanel result={comparison} reportA={entryA.report} reportB={entryB.report} />
            ) : null}
          </>
        )
      ) : null}
    </div>
  );
}

"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Activity,
  CircleAlert,
  FlaskConical,
  GitBranch,
  Globe,
  LayoutDashboard,
  Network,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { ExplanationButton } from "@/components/education/ExplanationButton";
import { getIntelligenceScenarioFocus } from "@/lib/scenarios/intelligenceFocus";
import { useIntelligenceReport } from "@/hooks/useIntelligenceReport";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { cn } from "@/lib/utils/cn";
import type { IntelligenceWorkspaceTab } from "@/types/intelligence";
import type { NetworkNodeRef } from "@/types/network";
import { OverviewPanel } from "./OverviewPanel";
import { SustainabilitySignalsSection } from "./SustainabilitySignalsSection";
import { DependencyExplorerPanel } from "./DependencyExplorerPanel";
import { VulnerabilityAssessmentPanel } from "./VulnerabilityAssessmentPanel";

function PanelLoading({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-center rounded-lg border border-line bg-panel/40 px-4 py-10 text-[11px] text-ink-faint">
      Loading {label}…
    </div>
  );
}

const StressTestingPanel = dynamic(
  () => import("./StressTestingPanel").then((module) => module.StressTestingPanel),
  { loading: () => <PanelLoading label="stress testing controls" /> },
);
const TopologyPanel = dynamic(
  () => import("./TopologyPanel").then((module) => module.TopologyPanel),
  { loading: () => <PanelLoading label="topology analysis" /> },
);

const TABS: readonly { id: IntelligenceWorkspaceTab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "dependencies", label: "Dependencies", icon: GitBranch },
  { id: "vulnerabilities", label: "Vulnerabilities", icon: ShieldAlert },
  { id: "stress", label: "Stress Testing", icon: FlaskConical },
  { id: "topology", label: "Topology", icon: Network },
];

export function IntelligenceWorkspace() {
  const router = useRouter();
  const activeScenario = useSimulationStore((state) => state.activeScenario);
  const activeScenarioId = useSimulationStore((state) => state.activeScenarioId);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const setWorkspaceMode = useInterfaceStore((state) => state.setWorkspaceMode);
  const [tab, setTab] = useState<IntelligenceWorkspaceTab>("overview");
  const analysisOptions = useMemo(
    () => ({
      includeRecommendations: true,
      coverageStepDeg: 30,
      dependencySampleStepDeg: 30,
    }),
    [],
  );
  const report = useIntelligenceReport(analysisOptions);
  const focus = useMemo(() => getIntelligenceScenarioFocus(activeScenarioId), [activeScenarioId]);
  const interSatelliteLinksEnabled = activeScenario.network?.interSatelliteLinksEnabled ?? false;

  const handleSelectNode = useCallback(
    (ref: NetworkNodeRef): void => {
      selectEntity({ kind: ref.kind, id: ref.id });
      setInspectorTab("inspect");
    },
    [selectEntity, setInspectorTab],
  );

  const openEarthLayers = (): void => {
    setInspectorTab("inspect");
    setWorkspaceMode("infrastructure");
    router.push("/simulation");
  };

  return (
    <div className="h-full overflow-y-auto" data-explain-id="intelligence-workspace">
      <div className="mx-auto w-full max-w-[1320px] px-4 pb-16 pt-4 sm:px-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold tracking-tight text-ink">Infrastructure Intelligence</h1>
              <ExplanationButton explanationId="intelligence-workspace" mode="chip" />
            </div>
            <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-muted">
              Analyze dependencies, critical components, vulnerabilities, hypothetical stress tests, and failure propagation from the current simulated snapshot. All findings are computed from the simulation models; recommendations marked as tested are validated in an isolated copy.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-md border border-line px-3 py-2 text-right">
              <div className="text-[10px] text-ink-faint">Active scenario</div>
              <div className="mt-0.5 max-w-[210px] truncate text-[12px] font-medium text-ink">{activeScenario.name}</div>
              <div className="mt-0.5 font-mono text-[10px] text-ink-faint">
                {report !== null ? `Snapshot T+${report.generatedAtSimSeconds.toFixed(1)}s` : "Analyzing…"}
              </div>
            </div>
            <Link href="/intelligence?section=autonomy" className="cf-btn h-8 text-[11px]">
              Agent decisions →
            </Link>
            <button type="button" onClick={openEarthLayers} className="cf-btn h-8 text-[11px]">
              <Globe aria-hidden="true" className="h-3.5 w-3.5" />
              3D intelligence layers
            </button>
          </div>
        </header>

        <p className="mt-2 rounded-md border border-line/70 bg-panel/35 px-2.5 py-1.5 text-[9px] leading-relaxed text-ink-faint">
          Infrastructure Intelligence computes analytical warnings and recommendations with its own models. Autonomous agents may observe supported simulation warnings but do not duplicate these vulnerability calculations; agent proposals and decisions are recorded separately in Decision Analysis. A recommendation is not an executed action.
        </p>

        {focus !== null ? (
          <section className="mt-3 rounded-lg border border-accent/25 bg-accent/[0.04] px-3.5 py-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-accent-strong">
                  <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                  Scenario investigation · {focus.scenarioName}
                </div>
                <div className="mt-0.5 text-[12px] font-medium text-ink">{focus.title}</div>
                <p className="mt-0.5 max-w-3xl text-[11px] leading-relaxed text-ink-muted">{focus.summary}</p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setTab(focus.suggestedTab)}
                  className="cf-btn cf-btn-primary h-7 text-[10px]"
                >
                  {TABS.find((entry) => entry.id === focus.suggestedTab)?.label ?? "Open"}
                </button>
                <button type="button" onClick={() => setTab("overview")} className="cf-btn h-7 text-[10px]">
                  Overview
                </button>
              </div>
            </div>
            <details className="mt-2 text-[10px] text-ink-muted">
              <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong/90 hover:text-accent-strong">
                Investigation prompts ({focus.prompts.length}) · suggested stress test
              </summary>
              <ul className="mt-1.5 list-inside list-disc space-y-0.5 leading-relaxed">
                {focus.prompts.map((prompt) => (
                  <li key={prompt}>{prompt}</li>
                ))}
              </ul>
              <p className="mt-1 text-ink-faint">Suggested test: {focus.suggestedStressTest}</p>
            </details>
          </section>
        ) : null}

        <div
          className="sticky top-0 z-10 -mx-4 mt-4 border-b border-line bg-abyss/95 px-4 backdrop-blur sm:-mx-6 sm:px-6"
          role="tablist"
          aria-label="Infrastructure intelligence views"
        >
          <div className="flex gap-1 overflow-x-auto py-2">
            {TABS.map((entry) => {
              const Icon = entry.icon;
              const active = tab === entry.id;
              const suggested = focus?.suggestedTab === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-tutorial-id={`intelligence-tab-${entry.id}`}
                  onClick={() => setTab(entry.id)}
                  className={cn(
                    "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-[11px] transition-colors",
                    active
                      ? "border-accent/40 bg-accent/[0.1] text-accent-strong"
                      : "border-transparent text-ink-muted hover:bg-white/[0.035] hover:text-ink",
                  )}
                >
                  <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                  {entry.label}
                  {suggested ? <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-label="Suggested for active scenario" /> : null}
                </button>
              );
            })}
          </div>
        </div>

        {report === null ? (
          <div className="mt-4 rounded-lg border border-line bg-panel/35 p-6" role="status" aria-live="polite">
            <div className="flex items-center gap-2 text-[12px] text-ink-muted">
              <Activity aria-hidden="true" className="h-4 w-4 animate-pulse text-accent" />
              Analyzing the current simulated infrastructure snapshot…
            </div>
            <p className="mt-1.5 text-[10px] text-ink-faint">
              The first analysis computes dependencies, criticality, vulnerabilities, topology, and tested recommendations. Later updates are cached and throttled.
            </p>
          </div>
        ) : (
          <div className="mt-4">
            {tab === "overview" ? (
              <>
                <OverviewPanel
                  report={report}
                  onOpenTab={setTab}
                  onSelectNode={handleSelectNode}
                  showRecommendations
                />
                <SustainabilitySignalsSection />
              </>
            ) : null}
            {tab === "dependencies" ? (
              <DependencyExplorerPanel
                report={report}
                selectedEntity={selectedEntity}
                onSelectEntity={selectEntity}
              />
            ) : null}
            {tab === "vulnerabilities" ? <VulnerabilityAssessmentPanel report={report} /> : null}
            {tab === "stress" ? (
              <StressTestingPanel
                key={activeScenarioId}
                report={report}
                interSatelliteLinksEnabled={interSatelliteLinksEnabled}
              />
            ) : null}
            {tab === "topology" ? <TopologyPanel report={report} onOpenTab={setTab} /> : null}
          </div>
        )}

        <footer className="mt-8 border-t border-line/70 pt-3 text-[10px] leading-relaxed text-ink-faint">
          <div className="flex items-start gap-1.5">
            <CircleAlert aria-hidden="true" className="mt-0.5 h-3 w-3 shrink-0" />
            <p>
              Simulated findings are not real-world engineering predictions. Connectivity is evaluated from modeled orbital geometry, line-of-sight rules, link capacities, demand allocation, and documented thresholds. No generative AI is used: every finding, propagation stage, and tested recommendation comes from deterministic calculations on the simulation state. Smart layers in the 3D view never change simulation state; use the 3D Intelligence Layers button to inspect them on the Earth view.
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}

"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowRight, Leaf } from "lucide-react";
import type { SustainabilityFindingSeverity } from "@/lib/sustainability/analytics/SustainabilityFindings";
import {
  FINDING_THRESHOLDS,
  buildSustainabilityFindings,
} from "@/lib/sustainability/analytics/SustainabilityFindings";
import { computeOrbitalDensity } from "@/lib/sustainability/environment/OrbitalDensity";
import {
  catalogIsSampled,
  catalogSamplingNote,
  summarizeOrbitalEnvironment,
} from "@/lib/sustainability/environment/OrbitalEnvironment";
import { useSustainabilityStore } from "@/store/sustainabilityStore";

function severityTone(severity: SustainabilityFindingSeverity): string {
  switch (severity) {
    case "high":
      return "border-red-400/40 bg-red-400/10 text-red-200";
    case "medium":
      return "border-amber-400/40 bg-amber-400/10 text-amber-200";
    default:
      return "border-line bg-white/[0.03] text-ink-muted";
  }
}

function kindLabel(kind: string): string {
  switch (kind) {
    case "single-region-congestion":
      return "single-region congestion";
    case "close-approach-pattern":
      return "close-approach pattern";
    case "density-driver":
      return "modeled density driver";
    case "population-composition":
      return "population composition";
    default:
      return kind;
  }
}

/**
 * Infrastructure Intelligence integration for Phase 13. Findings are derived
 * only from the objects loaded in Space Sustainability and the latest actual
 * screening result. Nothing here runs automatically or fabricates evidence.
 */
export function SustainabilitySignalsSection() {
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const realCatalog = useSustainabilityStore((state) => state.realCatalog);
  const screeningResult = useSustainabilityStore((state) => state.screeningResult);

  const objects = useMemo(
    () => [...realObjects, ...hypotheticalObjects, ...debrisFragmentObjects],
    [realObjects, hypotheticalObjects, debrisFragmentObjects],
  );
  const findings = useMemo(() => {
    if (objects.length === 0) return [];
    const sampledDataset = catalogIsSampled(realCatalog);
    const sampledNote = catalogSamplingNote(realCatalog);
    const environment = summarizeOrbitalEnvironment(objects, { sampledDataset, sampledNote });
    const density = computeOrbitalDensity(objects, { sampledDataset, sampledNote });
    return buildSustainabilityFindings({ environment, density, screening: screeningResult });
  }, [objects, realCatalog, screeningResult]);

  return (
    <section
      aria-label="Orbital sustainability signals"
      className="mt-4 rounded-lg border border-line bg-panel/35 p-3.5"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5">
            <Leaf aria-hidden="true" className="h-3.5 w-3.5 text-emerald-300" />
            <h2 className="text-[13px] font-semibold text-ink">Orbital sustainability signals</h2>
          </div>
          <p className="mt-0.5 max-w-3xl text-[10px] leading-relaxed text-ink-muted">
            Transparent evidence-based findings computed from the objects loaded in Space Sustainability
            (real catalog, hypothetical objects and simulated fragments) and the latest actual conjunction
            screening run. These are model findings, not a collision-risk assessment or operational forecast.
          </p>
        </div>
        <Link href="/sustainability" className="cf-btn h-7 shrink-0 text-[10px]">
          Open Space Sustainability
          <ArrowRight aria-hidden="true" className="h-3 w-3" />
        </Link>
      </div>

      {objects.length === 0 ? (
        <div className="mt-2.5 rounded-md border border-line/70 bg-void/30 px-2.5 py-2 text-[10px] leading-relaxed text-ink-faint">
          No orbital environment objects are loaded in Space Sustainability yet. Load a catalog object group
          or create hypothetical objects in the Orbital Environment tab, then run conjunction screening to
          get evidence-based congestion, density and close-approach findings here.
        </div>
      ) : findings.length === 0 ? (
        <div className="mt-2.5 rounded-md border border-line/70 bg-void/30 px-2.5 py-2 text-[10px] leading-relaxed text-ink-faint">
          {objects.length} loaded object(s) currently do not meet any documented sustainability signal
          threshold (single-region share ≥ {(FINDING_THRESHOLDS.regionShareForCongestionFinding * 100).toFixed(0)}%
          with ≥ {FINDING_THRESHOLDS.minimumObjectsForCongestionFinding} objects; densest shell/cell ≥{" "}
          {FINDING_THRESHOLDS.densityCellObjectsForFinding} objects; ≥{" "}
          {(FINDING_THRESHOLDS.debrisShareForCompositionFinding * 100).toFixed(0)}% debris/fragments; or an
          actual screening run). Absence of findings is not proof of low real-world risk.
        </div>
      ) : (
        <ul className="mt-2.5 space-y-2">
          {findings.map((finding) => (
            <li key={finding.id} className="rounded-md border border-line/70 bg-void/25 px-2.5 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-ink">{finding.title}</span>
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[8px] font-semibold uppercase ${severityTone(finding.severity)}`}
                >
                  {finding.severity}
                </span>
                <span className="text-[9px] text-ink-faint">{kindLabel(finding.kind)}</span>
              </div>
              <ul className="mt-1 list-inside list-disc space-y-0.5 text-[9px] leading-relaxed text-ink-muted">
                {finding.evidence.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
                <strong className="font-medium text-ink-muted">Suggested investigation:</strong>{" "}
                {finding.recommendation}
              </p>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
        Thresholds: region share ≥ {(FINDING_THRESHOLDS.regionShareForCongestionFinding * 100).toFixed(0)}%
        with ≥ {FINDING_THRESHOLDS.minimumObjectsForCongestionFinding} objects; densest shell or cell ≥{" "}
        {FINDING_THRESHOLDS.densityCellObjectsForFinding} objects; debris/fragments ≥{" "}
        {(FINDING_THRESHOLDS.debrisShareForCompositionFinding * 100).toFixed(0)}%; repeated screened pair ≥{" "}
        {FINDING_THRESHOLDS.repeatedPairCountForPatternFinding} approaches. Density is modeled object count
        per mean-altitude shell volume, not spatial flux. The Infrastructure Intelligence topology findings
        above come from the active simulation snapshot and are separate calculations.
      </p>
    </section>
  );
}

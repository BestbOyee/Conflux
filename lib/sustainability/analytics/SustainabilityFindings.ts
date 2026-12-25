/**
 * Evidence-based orbital sustainability findings for Infrastructure
 * Intelligence integration. Every finding is derived from actual population,
 * density or conjunction calculations on the loaded objects; no generative AI
 * and no arbitrary thresholds hidden in UI code.
 */

import type {
  ConjunctionScreeningResult,
  OrbitalDensityAnalysis,
  OrbitalEnvironmentSummary,
} from "@/types/sustainability";
import { formatSeparationDistance } from "./ConjunctionAnalytics";

export type SustainabilityFindingSeverity = "info" | "medium" | "high";

export interface SustainabilityFinding {
  id: string;
  title: string;
  severity: SustainabilityFindingSeverity;
  evidence: string[];
  recommendation: string;
  kind: "single-region-congestion" | "close-approach-pattern" | "density-driver" | "population-composition";
}

export const FINDING_THRESHOLDS = {
  regionShareForCongestionFinding: 0.6,
  minimumObjectsForCongestionFinding: 5,
  repeatedPairCountForPatternFinding: 2,
  densityCellObjectsForFinding: 5,
  debrisShareForCompositionFinding: 0.4,
} as const;

export function buildSustainabilityFindings(input: {
  environment: OrbitalEnvironmentSummary;
  density: OrbitalDensityAnalysis;
  screening?: ConjunctionScreeningResult | null;
}): SustainabilityFinding[] {
  const { environment, density, screening } = input;
  const findings: SustainabilityFinding[] = [];
  const total = environment.totalObjects;

  // 1. Hypothetical single-region congestion issue.
  if (total >= FINDING_THRESHOLDS.minimumObjectsForCongestionFinding) {
    const sortedRegions = [...environment.regionCounts]
      .filter((region) => region.regionId !== "unclassified")
      .sort((left, right) => right.count - left.count);
    const top = sortedRegions[0];
    if (top !== undefined && top.count / total >= FINDING_THRESHOLDS.regionShareForCongestionFinding) {
      findings.push({
        id: "finding-region-concentration",
        kind: "single-region-congestion",
        title: `${top.label} holds ${(top.count / total * 100).toFixed(0)}% of loaded objects`,
        severity: top.count >= 10 ? "medium" : "info",
        evidence: [
          `${top.count} of ${total} loaded objects are assigned to ${top.label}.`,
          `Threshold for this finding: a single region holds ≥ ${(FINDING_THRESHOLDS.regionShareForCongestionFinding * 100).toFixed(0)}% of loaded objects with at least ${FINDING_THRESHOLDS.minimumObjectsForCongestionFinding} loaded objects.`,
          environment.sampledDataset
            ? `Loaded dataset limitation: ${environment.sampledNote}`
            : "The loaded dataset is used as loaded; it may still be a small sample of Earth orbit.",
        ],
        recommendation:
          "Examine the region's altitude shell concentration and consider spreading proposed deployments across altitude bands. This is an object-count concentration finding, not a collision-risk assessment.",
      });
    }
  }

  // 2. Density driver: altitude shell / altitude-inclination cell concentration.
  const densestShell = [...density.altitudeShells]
    .filter((shell) => shell.count > 0)
    .sort(
      (left, right) =>
        right.objectsPerMillionKm3 - left.objectsPerMillionKm3 ||
        right.count - left.count ||
        left.label.localeCompare(right.label),
    )[0];
  const densestCell = [...density.cells]
    .sort(
      (left, right) =>
        right.count - left.count ||
        left.altitudeBandLabel.localeCompare(right.altitudeBandLabel) ||
        left.inclinationBandLabel.localeCompare(right.inclinationBandLabel),
    )[0];
  if (
    densestShell !== undefined &&
    (densestShell.count >= FINDING_THRESHOLDS.densityCellObjectsForFinding ||
      (densestCell?.count ?? 0) >= FINDING_THRESHOLDS.densityCellObjectsForFinding)
  ) {
    const evidence: string[] = [
      `Densest modeled altitude shell: ${densestShell.label} with ${densestShell.count} object(s), ${densestShell.objectsPerMillionKm3.toExponential(2)} objects per million km³ (mean-altitude shell volume).`,
    ];
    if (densestCell !== undefined && densestCell.count > 0) {
      evidence.push(
        `Largest altitude–inclination cell: ${densestCell.altitudeBandLabel} × ${densestCell.inclinationBandLabel} with ${densestCell.count} object(s).`,
      );
    }
    evidence.push(
      `Threshold for this finding: at least ${FINDING_THRESHOLDS.densityCellObjectsForFinding} objects in the densest shell or cell.`,
      `Definition: ${density.definitionNote}`,
    );
    findings.push({
      id: "finding-density-driver",
      kind: "density-driver",
      title: `Modeled object density concentrates in ${densestShell.label}`,
      severity: densestShell.count >= 10 ? "medium" : "info",
      evidence,
      recommendation:
        "Check whether new infrastructure must occupy this mean-altitude band. Density here is object count per modeled shell volume, not spatial flux or collision probability.",
    });
  }

  // 3. Close-approach patterns from an actual screening run.
  if (screening !== undefined && screening !== null && screening.conjunctions.length > 0) {
    const pairCounts = new Map<string, { names: string; count: number; closest: number }>();
    for (const record of screening.conjunctions) {
      const key = `${record.first.objectId}|${record.second.objectId}`;
      const existing = pairCounts.get(key);
      if (existing === undefined) {
        pairCounts.set(key, {
          names: `${record.first.name} ↔ ${record.second.name}`,
          count: 1,
          closest: record.minimumSeparationMeters,
        });
      } else {
        existing.count += 1;
        existing.closest = Math.min(existing.closest, record.minimumSeparationMeters);
      }
    }
    const repeated = [...pairCounts.entries()]
      .filter(([, entry]) => entry.count >= FINDING_THRESHOLDS.repeatedPairCountForPatternFinding)
      .sort((left, right) => right[1].count - left[1].count);
    const closestRecord = [...screening.conjunctions].sort(
      (left, right) => left.minimumSeparationMeters - right.minimumSeparationMeters,
    )[0];
    if (closestRecord !== undefined) {
      const evidence = [
        `${screening.conjunctions.length} geometric close approach(es) found for ${screening.selectedObjectCount} selected objects over ${(screening.screeningEndUnixSeconds - screening.screeningStartUnixSeconds) / 3_600} h at a ${(screening.thresholdMeters / 1_000).toFixed(0)} km threshold.`,
        `Closest modeled separation: ${formatSeparationDistance(closestRecord.minimumSeparationMeters)} at relative speed ${(closestRecord.relativeVelocityMetersPerSecond / 1_000).toFixed(2)} km/s.`,
        "Geometric screening only: no covariance or collision probability is available.",
      ];
      if (repeated.length > 0) {
        evidence.push(
          `Pairs with repeated modeled approaches: ${repeated.map(([, entry]) => `${entry.names} (${entry.count}×, closest ${formatSeparationDistance(entry.closest)})`).join("; ")}.`,
        );
      }
      findings.push({
        id: "finding-close-approach-pattern",
        kind: "close-approach-pattern",
        title: repeated.length > 0 ? "Repeated modeled close-approach pattern" : "Modeled close approaches identified",
        severity: repeated.length > 0 ? "medium" : "info",
        evidence,
        recommendation:
          "Inspect each close approach in the Conjunctions tab and evaluate a hypothetical avoidance maneuver in the Avoidance Laboratory. Do not treat a listed approach as a confirmed collision risk.",
      });
    }
  } else if (screening !== undefined && screening !== null && screening.conjunctions.length === 0) {
    findings.push({
      id: "finding-no-conjunctions",
      kind: "close-approach-pattern",
      title: "No modeled close approaches in the screened interval",
      severity: "info",
      evidence: [
        `${screening.selectedObjectCount} selected object(s), ${screening.screenedPairCount} candidate pair(s) screened, threshold ${(screening.thresholdMeters / 1_000).toFixed(0)} km, sample step ${screening.sampleStepSeconds} s.`,
        "A zero result applies only to the chosen objects, interval, threshold and sample step.",
      ],
      recommendation:
        "Widen the interval or threshold if you want to explore more of the modeled environment. Zero reported approaches is not proof that no risk exists.",
    });
  }

  // 4. Population composition finding.
  const debrisCount = environment.categoryCounts
    .filter((entry) => entry.category === "cataloged-debris" || entry.category === "hypothetical-fragment")
    .reduce((sum, entry) => sum + entry.count, 0);
  if (total > 0 && debrisCount / total >= FINDING_THRESHOLDS.debrisShareForCompositionFinding) {
    findings.push({
      id: "finding-debris-composition",
      kind: "population-composition",
      title: `${(debrisCount / total * 100).toFixed(0)}% of loaded objects are debris or simulated fragments`,
      severity: "info",
      evidence: [
        `${debrisCount} debris/fragment objects out of ${total} loaded objects.`,
        `Components: ${environment.categoryCounts.map((entry) => `${entry.category} ${entry.count}`).join(", ")}.`,
        environment.sampledDataset
          ? `Sampled dataset: ${environment.sampledNote}`
          : "Counts use only the loaded objects; they are not a complete orbital census.",
      ],
      recommendation:
        "Review fragmentation assumptions and the long-term sustainability model in the Sustainability tab to compare mitigation policies.",
    });
  }

  return findings;
}

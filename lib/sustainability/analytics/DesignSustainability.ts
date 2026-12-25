/**
 * Optional orbital sustainability check for Engineering Design Laboratory
 * designs. Pure, deterministic and independent of React. It evaluates the
 * proposed design's circular orbits with the same region and density
 * definitions as the Space Sustainability workspace.
 */

import type { SustainabilityRegionId } from "@/types/sustainability";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { classifyOrbit } from "@/lib/real-world/catalog/SatelliteRecord";
import { assignOrbitalRegion, SUSTAINABILITY_REGION_IDS, regionLabel } from "@/lib/sustainability/environment/OrbitalRegions";
import { ALTITUDE_SHELLS, shellVolumeKm3 } from "@/lib/sustainability/environment/OrbitalDensity";

export interface DesignSustainabilityConstraint {
  id: string;
  label: string;
  value: number;
  limit: number;
  unit: string;
  met: boolean;
  definition: string;
}

export interface DesignSustainabilityFinding {
  id: string;
  severity: "info" | "medium";
  title: string;
  evidence: string[];
  recommendation: string;
}

export interface DesignSustainabilityCheck {
  label: "CALCULATED";
  satelliteCount: number;
  regionCounts: Record<SustainabilityRegionId, number>;
  regionShares: Record<SustainabilityRegionId, number>;
  altitudeShells: Array<{
    label: string;
    count: number;
    objectsPerMillionKm3: number;
  }>;
  maxObjectsPerShell: number;
  densestShellLabel: string | null;
  maxLeoShare: number;
  constraints: DesignSustainabilityConstraint[];
  constraintsMet: boolean;
  findings: DesignSustainabilityFinding[];
  notes: string[];
  limitations: string[];
}

export interface DesignSustainabilityOptions {
  /** Optional maximum objects in any modeled altitude shell. Null disables the constraint. */
  maxObjectsPerShell?: number | null;
  /** Optional maximum share of the design in LEO, [0, 1]. Null disables the constraint. */
  maxLeoShare?: number | null;
}

export const DEFAULT_DESIGN_SUSTAINABILITY_LIMITS = Object.freeze({
  maxObjectsPerShell: 12,
  maxLeoShare: 0.75,
});

export const DESIGN_SUSTAINABILITY_LIMITATIONS: readonly string[] = [
  "Uses only the design's circular satellite orbits and the CONFLUX exploration region/density definitions.",
  "Not a collision-risk or conjunction assessment; time-dependent positions and other catalog objects are not included.",
  "Object-count and share constraints are optional educational planning limits, not regulations or engineering certification.",
  "Shell density uses mean orbital altitude and modeled shell volume, identical to the Space Sustainability density definition.",
];

export function evaluateDesignSustainability(
  input: { satellites: ReadonlyArray<{ id: string; name: string; semiMajorAxisMeters: number }> },
  options: DesignSustainabilityOptions = {},
): DesignSustainabilityCheck {
  const maxPerShell = options.maxObjectsPerShell ?? DEFAULT_DESIGN_SUSTAINABILITY_LIMITS.maxObjectsPerShell;
  const maxLeoShare = options.maxLeoShare ?? DEFAULT_DESIGN_SUSTAINABILITY_LIMITS.maxLeoShare;
  const regionCounts: Record<SustainabilityRegionId, number> = { leo: 0, meo: 0, geo: 0, high: 0 };
  const shellCounts = ALTITUDE_SHELLS.map(() => 0);
  let unclassified = 0;

  for (const satellite of input.satellites) {
    const a = satellite.semiMajorAxisMeters;
    if (!Number.isFinite(a) || a <= EARTH_MEAN_RADIUS_METERS) {
      unclassified += 1;
      continue;
    }
    const e = 0; // the design engine uses circular orbits
    const periodSeconds = 2 * Math.PI * Math.sqrt(a ** 3 / 3.986004418e14);
    const apogeeMeters = a * (1 + e) - EARTH_MEAN_RADIUS_METERS;
    const perigeeMeters = a * (1 - e) - EARTH_MEAN_RADIUS_METERS;
    const derived = {
      semiMajorAxisMeters: a,
      apogeeAltitudeMeters: apogeeMeters,
      perigeeAltitudeMeters: perigeeMeters,
      orbitalPeriodSeconds: periodSeconds,
      orbitClassification: classifyOrbit({
        periodSeconds,
        apogeeAltitudeMeters: apogeeMeters,
        perigeeAltitudeMeters: perigeeMeters,
        eccentricity: e,
      }),
      formulaNote: "CALCULATED for design sustainability check.",
      label: "CALCULATED" as const,
    };
    const region = assignOrbitalRegion(derived);
    if (region !== "unclassified") regionCounts[region] += 1;
    const altitudeKm = (a - EARTH_MEAN_RADIUS_METERS) / 1_000;
    const shellIndex = ALTITUDE_SHELLS.findIndex(
      (shell) => altitudeKm >= shell.minAltitudeKm && altitudeKm < shell.maxAltitudeKm,
    );
    const resolved = shellIndex === -1 ? ALTITUDE_SHELLS.length - 1 : shellIndex;
    shellCounts[resolved] = (shellCounts[resolved] ?? 0) + 1;
  }

  const satelliteCount = input.satellites.length;
  const countedDesign = Math.max(1, satelliteCount - unclassified);
  const regionShares: Record<SustainabilityRegionId, number> = {
    leo: regionCounts.leo / countedDesign,
    meo: regionCounts.meo / countedDesign,
    geo: regionCounts.geo / countedDesign,
    high: regionCounts.high / countedDesign,
  };
  const altitudeShells = ALTITUDE_SHELLS.map((shell, index) => {
    const count = shellCounts[index] ?? 0;
    const volume = shellVolumeKm3(shell.minAltitudeKm, shell.maxAltitudeKm);
    return {
      label: shell.label,
      count,
      objectsPerMillionKm3: count / (volume / 1_000_000),
    };
  });
  const densest = [...altitudeShells].sort(
    (left, right) =>
      right.count - left.count || right.objectsPerMillionKm3 - left.objectsPerMillionKm3 || left.label.localeCompare(right.label),
  )[0];
  const maxObjectsPerShell = densest?.count ?? 0;

  const constraints: DesignSustainabilityConstraint[] = [];
  if (maxPerShell !== null) {
    constraints.push({
      id: "max-objects-per-shell",
      label: "Maximum design objects in any modeled altitude shell",
      value: maxObjectsPerShell,
      limit: maxPerShell,
      unit: "objects",
      met: maxObjectsPerShell <= maxPerShell,
      definition:
        "Count of design satellites whose mean altitude falls in the same modeled altitude shell; shell definitions match the Space Sustainability density analysis.",
    });
  }
  if (maxLeoShare !== null) {
    constraints.push({
      id: "max-leo-share",
      label: "Maximum share of design satellites in the LEO exploration region",
      value: regionShares.leo * 100,
      limit: maxLeoShare * 100,
      unit: "%",
      met: regionShares.leo <= maxLeoShare,
      definition:
        "LEO here means the exploration region below 2,000 km mean altitude (non-elliptical); it is an altitude band, not a risk class.",
    });
  }
  const findings: DesignSustainabilityFinding[] = [];
  if (satelliteCount === 0) {
    findings.push({
      id: "design-empty",
      severity: "info",
      title: "No satellites in the design",
      evidence: ["The design has zero satellites."],
      recommendation: "Add satellites or choose a preset to evaluate orbital population and density.",
    });
  } else if (densest !== undefined && densest.count > 0) {
    findings.push({
      id: "design-densest-shell",
      severity: maxPerShell !== null && maxObjectsPerShell > maxPerShell ? "medium" : "info",
      title: `${maxObjectsPerShell} design satellite(s) share the ${densest.label} shell`,
      evidence: [
        `${maxObjectsPerShell} of ${satelliteCount} design satellites have a mean altitude in ${densest.label}.`,
        `Modeled shell density for the design: ${densest.objectsPerMillionKm3.toExponential(2)} objects per million km³ (design satellites only).`,
        `Region distribution: ${SUSTAINABILITY_REGION_IDS.map((region) => `${regionLabel(region)} ${regionCounts[region]}`).join(", ")}.`,
      ],
      recommendation:
        "Spread satellites across altitude shells or reduce the count in one shell if sustainability is an optional objective. This is a design-level count check, not a conjunction or collision-risk assessment.",
    });
  }
  if (regionShares.leo > 0.6 && satelliteCount > 0) {
    findings.push({
      id: "design-leo-concentration",
      severity: maxLeoShare !== null && regionShares.leo > maxLeoShare ? "medium" : "info",
      title: `${(regionShares.leo * 100).toFixed(0)}% of design satellites are in the LEO exploration region`,
      evidence: [
        `${regionCounts.leo} of ${satelliteCount} design satellites are assigned to LEO.`,
        "LEO is an altitude exploration region; sharing it does not imply a collision risk.",
      ],
      recommendation:
        "Consider whether some satellites could use MEO or another band, and evaluate coverage and resilience tradeoffs with the design objectives.",
    });
  }
  const notes: string[] = [];
  if (unclassified > 0) notes.push(`${unclassified} satellite(s) have unusable orbit geometry and were excluded from region counts.`);
  if (satelliteCount === 0) notes.push("No satellites available to evaluate.");
  const constraintsMet = constraints.every((constraint) => constraint.met);
  return {
    label: "CALCULATED",
    satelliteCount,
    regionCounts,
    regionShares,
    altitudeShells,
    maxObjectsPerShell,
    densestShellLabel: densest?.label ?? null,
    maxLeoShare: regionShares.leo,
    constraints,
    constraintsMet,
    findings,
    notes,
    limitations: [...DESIGN_SUSTAINABILITY_LIMITATIONS],
  };
}

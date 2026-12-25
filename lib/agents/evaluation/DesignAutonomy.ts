/**
 * Isolated autonomy comparison for an Engineering Design Laboratory draft.
 *
 * The design inventory (satellites, ground stations, demand, failed links) is
 * copied into a temporary scenario definition. No saved design or report is
 * changed, and agents cannot alter the infrastructure inventory.
 */

import type {
  AgentPolicyType,
  AutonomyLevel,
  PolicyComparisonConfig,
  PolicyComparisonResult,
} from "@/types/agents";
import type { EngineeringDesign } from "@/types/design";
import type { ScenarioDefinition } from "@/types/scenarios";
import { weightsForPreset, type PolicyPresetId } from "@/lib/agents/policies/PolicyConfiguration";
import { runPolicyComparison } from "./PolicyComparison";

export interface DesignAutonomyOptions {
  policyType: AgentPolicyType;
  policyPreset: PolicyPresetId;
  autonomyLevel: AutonomyLevel;
  cooperative: boolean;
  includeOperationalCoordination: boolean;
}

export function scenarioFromDesign(design: EngineeringDesign, baseScenario: ScenarioDefinition): ScenarioDefinition {
  return {
    id: `design-autonomy-${design.id}`,
    name: `${design.name} — design autonomy study`,
    description:
      "Isolated hypothetical scenario built from the current Engineering Design Laboratory draft for autonomy comparison. Infrastructure is a SIMULATED draft, not sourced data.",
    seed: baseScenario.seed,
    satellites: design.satellites.map((satellite) => ({ ...satellite })),
    groundStations: design.groundStations.map((station) => ({ ...station })),
    network: {
      interSatelliteLinksEnabled: design.interSatelliteLinksEnabled,
      networkUpdateIntervalSeconds: design.networkUpdateIntervalSeconds,
    },
    initialDemandByNodeKey: { ...design.demandByNodeKey },
    initialFailedLinkIds: [...design.failedLinkIds],
    objective: "Compare infrastructure operation with and without autonomous coordination under the same modeled conditions.",
    concepts: "Agent architectures are deterministic decision policies over existing simulation controls; they do not modify the design inventory.",
  };
}

export function runDesignAutonomyComparison(args: {
  design: EngineeringDesign;
  baseScenario: ScenarioDefinition;
  options: DesignAutonomyOptions;
  durationSimSeconds?: number;
}): PolicyComparisonResult {
  const scenario = scenarioFromDesign(args.design, args.baseScenario);
  const monitoringConfig: PolicyComparisonConfig = {
    id: "design-monitoring-only",
    label: "Without autonomous operational coordination",
    policyType: "rule-based",
    autonomyLevel: 1,
    cooperative: false,
    weights: weightsForPreset("balanced"),
  };
  const weights = weightsForPreset(args.options.policyPreset);
  const coordinatedConfig: PolicyComparisonConfig = {
    id: "design-coordinated",
    label: `With ${args.options.cooperative ? "cooperative " : ""}${args.options.policyType} coordination`,
    policyType: args.options.policyType,
    autonomyLevel: args.options.autonomyLevel,
    cooperative: args.options.cooperative,
    weights,
  };
  const configs =
    args.options.includeOperationalCoordination && coordinatedConfig.autonomyLevel > 1
      ? [monitoringConfig, coordinatedConfig]
      : [monitoringConfig];
  return runPolicyComparison({
    scenario,
    configs,
    durationSimSeconds: args.durationSimSeconds ?? 120,
    decisionIntervalSeconds: 5,
  });
}

export const DESIGN_AUTONOMY_ASSUMPTIONS: readonly string[] = [
  "The current draft infrastructure is copied into an isolated temporary scenario for this comparison only.",
  "The design inventory never changes. Agents can only act on operational controls that the simulation models.",
  "Monitoring-only represents no autonomous operational actions; a human operator would need to act manually.",
  "Pending approvals are not auto-approved in an automated run, so higher autonomy levels can execute more actions without a human present.",
  "Results are deterministic educational model outputs, not certified operational performance or a prediction of real spacecraft behavior.",
];

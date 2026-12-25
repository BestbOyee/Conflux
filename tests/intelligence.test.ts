import { describe, expect, it } from "vitest";
import { degToRad, kmToMeters } from "@/lib/simulation/shared/units";
import { eciToGeodetic } from "@/lib/simulation/space/coordinateTransforms";
import { createConfiguredGroundStation } from "@/lib/simulation/space/groundStations";
import { createCommunicationGraph } from "@/lib/simulation/network/networkModel";
import { buildEngine, makeSatelliteDefinition, makeStation, orbitOverStationAtEpoch, stateOf } from "./phase4Fixtures";
import { analyzeDependencies } from "@/lib/simulation/intelligence/dependencyAnalysis";
import { assessCriticalInfrastructure } from "@/lib/simulation/intelligence/criticality";
import { assessVulnerabilities } from "@/lib/simulation/intelligence/vulnerabilityAssessment";
import { analyzeFailurePropagation } from "@/lib/simulation/intelligence/failurePropagation";
import {
  createPairwiseFailureSpecs,
  createStandardStressSpecs,
  DEFAULT_MAX_COMBINATION_TESTS,
  runStressTest,
  runStressTestBatch,
} from "@/lib/simulation/intelligence/stressTesting";
import { computeTopologyLayout } from "@/lib/simulation/intelligence/topologyAnalysis";
import { evaluateRecommendationAction, generateRecommendations } from "@/lib/simulation/intelligence/recommendations";
import {
  clearIntelligenceCache,
  computeIntelligenceReport,
  getCachedIntelligenceReport,
  intelligenceCacheKey,
} from "@/lib/simulation/intelligence/intelligenceEngine";
import { evaluateHypotheticalState, type StressDraftApplication } from "@/lib/simulation/intelligence/hypothetical";
import {
  evaluateExperimentProgress,
} from "@/lib/scenarios/experimentProgress";
import { getPrimaryTrackForScenario } from "@/lib/scenarios/guidedExperiments";
import {
  HIDDEN_BOTTLENECK_SCENARIO_ID,
  HIDDEN_BOTTLENECK_STATION_ID,
  createHiddenBottleneckScenario,
} from "@/lib/scenarios/advancedScenarios";
import { GLOBAL_GROUND_NETWORK_SCENARIO_ID } from "@/lib/scenarios/globalGroundNetwork";
import { createScenarioById, DEFAULT_SCENARIO_ID } from "@/lib/scenarios/scenarioRegistry";
import { evaluateScenarioObjectives } from "@/lib/scenarios/scenarioEvaluation";
import { getIntelligenceScenarioFocus, listIntelligenceFocusScenarioIds } from "@/lib/scenarios/intelligenceFocus";
import { getExplanation, getInterfaceExplanation } from "@/lib/tutorial/explanationRegistry";
import { useSimulationStore } from "@/store/simulationStore";
import type {
  HypotheticalOptions,
  HypotheticalStateEvaluation,
  IntelligenceStateInput,
} from "@/types/intelligence";
import type { SimulationState } from "@/types/simulation";

const TEST_OPTIONS: HypotheticalOptions = {
  interSatelliteLinksEnabled: true,
  coverageStepDeg: 30,
  coverageMinimumElevationDeg: 10,
};

function inputFromState(state: SimulationState): IntelligenceStateInput {
  if (state.metrics === null) throw new Error("Expected metrics");
  return {
    satellites: state.satellites,
    groundStations: state.groundStations,
    links: state.links,
    metrics: state.metrics,
    failedLinkIds: state.failedLinkIds,
    demandByNodeKey: state.demandByNodeKey,
    environmentalEffects: state.environmentalEffects,
    epochUnixSeconds: state.epochUnixSeconds,
    simulationTimeSeconds: state.simulationTimeSeconds,
    baselineMetrics: state.baselineMetrics,
  };
}

function loadStoreScenario(scenarioId: string): IntelligenceStateInput {
  useSimulationStore.getState().loadScenario(scenarioId);
  useSimulationStore.getState().reset();
  return inputFromState(useSimulationStore.getState().simulationState);
}

function buildChainInput(): { input: IntelligenceStateInput; linkIds: string[] } {
  const station = makeStation({ id: "gs-origin", longitudeRad: 0 });
  const satA = makeSatelliteDefinition("sat-a", {
    meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station, degToRad(8)),
  });
  const satB = makeSatelliteDefinition("sat-b", {
    meanAnomalyAtEpochRad: orbitOverStationAtEpoch(station, degToRad(40)),
  });
  const { engine } = buildEngine({
    satellites: [satA, satB],
    groundStations: [station],
    engineOptions: { interSatelliteLinksEnabled: true },
  });
  const state = stateOf(engine);
  return {
    input: inputFromState(state),
    linkIds: state.links.map((link) => link.id).sort(),
  };
}

describe("dependency analysis on a known small network", () => {
  it("derives only real typed dependencies from the active chain S-A-B", () => {
    const { input, linkIds } = buildChainInput();
    expect(linkIds).toEqual(["link-is-sat-a-sat-b", "link-sg-sat-a-gs-origin"]);

    const dependencies = analyzeDependencies(input);
    expect(dependencies.articulationPointKeys).toEqual(["satellite:sat-a"]);
    expect(dependencies.edges.map((edge) => edge.kind)).toEqual([
      "direct-communication",
      "direct-communication",
      "operational-ground-access",
      "operational-ground-access",
    ]);
    expect(new Set(dependencies.edges.map((edge) => edge.id)).size).toBe(dependencies.edges.length);
    const directIds = dependencies.edges
      .filter((edge) => edge.kind === "direct-communication")
      .map((edge) => edge.routeLinkIds[0])
      .sort();
    expect(directIds).toEqual(linkIds);

    const profileB = dependencies.nodeProfiles["satellite:sat-b"];
    expect(profileB).toBeDefined();
    expect(profileB!.operationalDependencies).toHaveLength(1);
    expect(profileB!.operationalDependencies[0]).toMatchObject({
      target: { kind: "ground-station", id: "gs-origin" },
      isOnlyRoute: true,
      alternativeRouteCount: 0,
    });
    expect(profileB!.operationalDependencies[0]!.routeLinkIds).toEqual([
      "link-is-sat-a-sat-b",
      "link-sg-sat-a-gs-origin",
    ]);
    expect(profileB!.directLinkIds).toEqual(["link-is-sat-a-sat-b"]);
    expect(profileB!.singlePointOfFailure).toBe(false);

    const profileA = dependencies.nodeProfiles["satellite:sat-a"];
    expect(profileA!.dependentNodeKeys).toEqual(["satellite:sat-b"]);
    expect(profileA!.articulationPoint).toBe(true);
    expect(profileA!.singlePointOfFailure).toBe(true);

    const profileStation = dependencies.nodeProfiles["ground-station:gs-origin"];
    expect(profileStation!.dependentNodeKeys).toEqual(["satellite:sat-a", "satellite:sat-b"]);
    expect(profileStation!.operationalDependencies.map((dep) => dep.target.id)).toEqual(["sat-a", "sat-b"]);

    expect(dependencies.geographicDependencies.length).toBeGreaterThan(0);
    const africa = dependencies.geographicDependencies.find((entry) => entry.region === "africa");
    expect(africa).toBeDefined();
    expect(africa!.servingStationIds).toEqual(["gs-origin"]);
    expect(africa!.coveringSatelliteIds).toContain("sat-a");
    expect(africa!.sampledPoints).toBeGreaterThan(0);
  });

  it("distinguishes direct communication from operational dependency (no invented ground access)", () => {
    const { input } = buildChainInput();
    const dependencies = analyzeDependencies(input);
    const profileB = dependencies.nodeProfiles["satellite:sat-b"]!;
    // B has a direct link to A but its only ground route runs through A.
    expect(profileB.directNeighborKeys).toEqual(["satellite:sat-a"]);
    expect(profileB.operationalDependencies).toHaveLength(1);
    // A direct-communication edge is not an operational-ground-access edge.
    const directEdge = dependencies.edges.find((edge) => edge.id === "dep-direct-link-is-sat-a-sat-b");
    expect(directEdge?.kind).toBe("direct-communication");
    expect(directEdge?.description).toContain("does not imply an operational ground dependency");
  });
});

describe("criticality, centrality, articulation points, and bridges", () => {
  it("computes known graph measures and exposes every criticality component", () => {
    const { input } = buildChainInput();
    const dependencies = analyzeDependencies(input);
    const graph = createCommunicationGraph(input.satellites, input.groundStations, input.links);
    expect(graph.getArticulationPoints().map((ref) => `${ref.kind}:${ref.id}`)).toEqual(["satellite:sat-a"]);
    expect(graph.getBridges().map((link) => link.id).sort()).toEqual([
      "link-is-sat-a-sat-b",
      "link-sg-sat-a-gs-origin",
    ]);
    const betweenness = graph.getBetweennessCentrality();
    expect(betweenness["satellite:sat-a"]).toBeCloseTo(1, 6);
    expect(betweenness["satellite:sat-b"]).toBeCloseTo(0, 6);
    expect(betweenness["ground-station:gs-origin"]).toBeCloseTo(0, 6);

    const assessment = assessCriticalInfrastructure(input, dependencies, TEST_OPTIONS);
    expect(assessment.nodes.map((entry) => entry.key)).toEqual([
      "satellite:sat-a",
      "ground-station:gs-origin",
      "satellite:sat-b",
    ]);
    expect(assessment.nodes.map((entry) => entry.rank)).toEqual([1, 2, 3]);
    expect(assessment.singlePointOfFailureNodeKeys).toEqual([
      "ground-station:gs-origin",
      "satellite:sat-a",
    ]);
    expect(assessment.bridgeLinkIds.sort()).toEqual([
      "link-is-sat-a-sat-b",
      "link-sg-sat-a-gs-origin",
    ]);

    const a = assessment.nodes[0]!;
    expect(a.measures.degree).toBe(2);
    expect(a.measures.normalizedDegree).toBeCloseTo(1, 6);
    expect(a.measures.betweenness).toBeCloseTo(1, 6);
    expect(a.measures.normalizedBetweenness).toBeCloseTo(1, 6);
    expect(a.measures.articulationPoint).toBe(true);
    expect(a.measures.dependentNodeCount).toBe(1);
    expect(a.measures.reachableGroundStations).toBe(1);
    expect(a.measures.alternativeRouteCount).toBe(0);
    expect(a.measures.removalImpact).not.toBeNull();
    expect(a.measures.removalImpact!.groundReachableSatellitesBefore).toBe(2);
    expect(a.measures.removalImpact!.groundReachableSatellitesAfter).toBe(0);
    expect(a.measures.removalImpact!.satellitesLosingGroundAccessIds).toEqual(["sat-b"]);
    expect(a.components.removalConsequence).toBeCloseTo(
      0.4 * a.measures.removalImpact!.groundReachableLossFraction +
        0.25 * a.measures.removalImpact!.largestComponentLossFraction +
        0.2 * a.measures.removalImpact!.allocatedDemandLossFraction +
        0.15 * 1,
      2,
    );
    const recomputed =
      0.35 * a.components.removalConsequence +
      0.15 * a.components.betweenness +
      0.15 * a.components.dependents +
      0.1 * a.components.degree +
      0.1 * a.components.serviceImportance +
      0.15 * a.components.lackOfAlternatives;
    expect(a.criticalityScore).toBeCloseTo(recomputed, 2);
    expect(a.explanation.length).toBeGreaterThan(0);

    const satB = assessment.nodes.find((entry) => entry.key === "satellite:sat-b")!;
    expect(satB.measures.betweenness).toBe(0);
    expect(satB.singlePointOfFailure).toBe(false);
    expect(satB.criticalityScore).toBeLessThan(a.criticalityScore);

    const station = assessment.nodes.find((entry) => entry.key === "ground-station:gs-origin")!;
    expect(station.measures.dependentNodeCount).toBe(2);
    expect(station.measures.articulationPoint).toBe(false);
    expect(station.singlePointOfFailure).toBe(true);

    const linkAssessment = assessment.links.find((entry) => entry.linkId === "link-sg-sat-a-gs-origin")!;
    expect(linkAssessment.isBridge).toBe(true);
    expect(linkAssessment.removal.satellitesLosingGroundAccessIds).toEqual(["sat-a", "sat-b"]);
    const linkScore =
      0.4 * linkAssessment.removal.groundReachableLossFraction +
      0.25 * linkAssessment.removal.largestComponentLossFraction +
      0.2 * linkAssessment.removal.allocatedDemandLossFraction +
      0.15 * (linkAssessment.isBridge ? 1 : 0);
    expect(linkAssessment.criticalityScore).toBeCloseTo(linkScore, 2);
    expect(assessment.formula).toContain("0.35 × removalConsequence");
    expect(assessment.normalization).toContain("Brandes");
  });

  it("is deterministic and rule-based", () => {
    const { input } = buildChainInput();
    const first = computeIntelligenceReport(input, { ...TEST_OPTIONS, includeRecommendations: false });
    const second = computeIntelligenceReport(input, { ...TEST_OPTIONS, includeRecommendations: false });
    expect(second).toEqual(first);
    for (const entry of first.criticality.nodes) {
      expect(entry.criticalityScore).toBeGreaterThanOrEqual(0);
      expect(entry.criticalityScore).toBeLessThanOrEqual(1);
    }
    expect(first.criticality.nodes[0]!.criticalityScore).toBeGreaterThanOrEqual(
      first.criticality.nodes[1]!.criticalityScore,
    );
  });
});

describe("vulnerability assessment and topology on the known chain", () => {
  it("emits documented findings with evidence, cause, consequences, and mitigations", () => {
    const { input } = buildChainInput();
    const dependencies = analyzeDependencies(input);
    const criticality = assessCriticalInfrastructure(input, dependencies, TEST_OPTIONS);
    const assessment = assessVulnerabilities(input, dependencies, criticality, TEST_OPTIONS);

    for (const vulnerability of assessment.vulnerabilities) {
      expect(vulnerability.name.length).toBeGreaterThan(0);
      expect(["critical", "high", "medium", "low"]).toContain(vulnerability.severity);
      expect(vulnerability.severityRationale.length).toBeGreaterThan(0);
      expect(vulnerability.evidence.length).toBeGreaterThan(0);
      expect(vulnerability.whyExists.length).toBeGreaterThan(0);
      expect(vulnerability.consequences.length).toBeGreaterThan(0);
      expect(vulnerability.mitigations.length).toBeGreaterThan(0);
    }
    const totalBySeverity = Object.values(assessment.countsBySeverity).reduce((sum, value) => sum + value, 0);
    expect(totalBySeverity).toBe(assessment.vulnerabilities.length);
    const spof = assessment.vulnerabilities.find((entry) => entry.id === "spof-node-satellite:sat-a");
    expect(spof).toBeDefined();
    expect(spof!.category).toBe("single-point-of-failure");
    expect(spof!.affectedNodeKeys).toContain("satellite:sat-a");
    expect(spof!.severityRationale).toContain("50%");
    const bridgeLink = assessment.vulnerabilities.find((entry) => entry.id === "spof-link-link-is-sat-a-sat-b");
    expect(bridgeLink).toBeDefined();
    expect(bridgeLink!.affectedLinkIds).toEqual(["link-is-sat-a-sat-b"]);
    expect(bridgeLink!.evidence.join(" ")).toContain("Isolated link failure leaves 1 of 2");
    const dependence = assessment.vulnerabilities.find((entry) => entry.id === "station-dependence-gs-origin");
    expect(dependence).toBeDefined();
    expect(dependence!.affectedNodeKeys).toContain("satellite:sat-b");
    expect(assessment.severityCriteria.length).toBeGreaterThanOrEqual(4);
    expect(assessment.severityCriteria.join(" ")).toContain("ground-network access");
  });

  it("computes known topology metrics and deterministic layout", () => {
    const { input } = buildChainInput();
    const report = computeIntelligenceReport(input, { ...TEST_OPTIONS, includeRecommendations: false });
    const topology = report.topology;
    expect(topology.componentCount).toBe(1);
    expect(topology.diameter).toBe(2);
    expect(topology.averagePathLength).toBeCloseTo(4 / 3, 2);
    expect(topology.networkDensity).toBeCloseTo(2 / 3, 2);
    expect(topology.averageDegree).toBeCloseTo(4 / 3, 2);
    expect(topology.articulationPointKeys).toEqual(["satellite:sat-a"]);
    expect(topology.bridgeLinkIds.sort()).toEqual(["link-is-sat-a-sat-b", "link-sg-sat-a-gs-origin"]);
    expect(topology.isolatedNodeKeys).toEqual([]);
    expect(topology.components).toHaveLength(1);
    expect(topology.components[0]).toMatchObject({
      size: 3,
      operationalSatellites: 2,
      operationalGroundStations: 1,
      edgeCount: 2,
      diameter: 2,
    });
    expect(topology.redundancyDistribution).toMatchObject({ degreeOne: 2, degreeTwo: 1 });
    expect(Object.keys(topology.layout.positions).sort()).toEqual([
      "ground-station:gs-origin",
      "satellite:sat-a",
      "satellite:sat-b",
    ]);
    for (const position of Object.values(topology.layout.positions)) {
      expect(position.x).toBeGreaterThanOrEqual(0);
      expect(position.x).toBeLessThanOrEqual(topology.layout.width);
      expect(position.y).toBeGreaterThanOrEqual(0);
      expect(position.y).toBeLessThanOrEqual(topology.layout.height);
    }
    const layoutAgain = computeTopologyLayout(topology.nodes);
    expect(layoutAgain).toEqual(topology.layout);
    expect(computeTopologyLayout(topology.nodes)).toEqual(layoutAgain);
    expect(topology.nodes.find((node) => node.key === "satellite:sat-a")).toMatchObject({
      critical: true,
      vulnerable: true,
      singlePointOfFailure: true,
      componentIndex: 0,
    });
  });

  it("reports fragmentation, disconnected components, and isolated nodes on a sparse network", () => {
    const input = loadStoreScenario(GLOBAL_GROUND_NETWORK_SCENARIO_ID);
    const report = computeIntelligenceReport(input, { ...TEST_OPTIONS, includeRecommendations: false });
    const topology = report.topology;
    expect(topology.componentCount).toBeGreaterThan(1);
    expect(topology.diameter).toBeNull();
    expect(topology.averagePathLength).toBeNull();
    expect(topology.largestComponentSize).toBe(3);
    expect(topology.largestComponentFraction).toBeCloseTo(3 / 18, 6);
    expect(topology.fragmentation).toBeCloseTo(1 - 3 / 18, 2);
    expect(topology.isolatedNodeKeys.length).toBeGreaterThan(0);
    expect(topology.components.reduce((sum, component) => sum + component.size, 0)).toBe(18);
    expect(topology.nodes.find((node) => node.key === "ground-station:gs-tokyo")?.groundReachable).toBe(true);
    expect(topology.nodes.find((node) => node.key === "ground-station:gs-boulder")?.groundReachable).toBe(true);
    expect(report.vulnerabilities.vulnerabilities.some((entry) => entry.id === "isolated-infrastructure")).toBe(true);
    expect(report.vulnerabilities.vulnerabilities.some((entry) => entry.id === "weakly-connected-regions")).toBe(true);
  });
});

describe("stress testing isolation and supported failure propagation", () => {
  function runAllKinds(input: IntelligenceStateInput) {
    const activeLink = input.links.find((link) => link.status === "active");
    expect(activeLink).toBeDefined();
    return {
      station: runStressTest(input, { kind: "remove-ground-station", groundStationId: HIDDEN_BOTTLENECK_STATION_ID }, TEST_OPTIONS),
      satellite: runStressTest(input, { kind: "remove-satellite", satelliteId: "demo-sat-10" }, TEST_OPTIONS),
      link: runStressTest(input, { kind: "fail-link", linkId: activeLink!.id }, TEST_OPTIONS),
      multiple: runStressTest(
        input,
        {
          kind: "multiple-failures",
          satelliteIds: ["demo-sat-10"],
          groundStationIds: [HIDDEN_BOTTLENECK_STATION_ID],
          linkIds: [activeLink!.id],
        },
        TEST_OPTIONS,
      ),
      regional: runStressTest(input, { kind: "regional-loss", region: "asia" }, TEST_OPTIONS),
      percentage: runStressTest(input, { kind: "percentage-loss", percentage: 50 }, TEST_OPTIONS),
      capacity: runStressTest(input, { kind: "capacity-reduction", percentage: 50, target: "ground-stations" }, TEST_OPTIONS),
      demand: runStressTest(input, { kind: "demand-increase", percentage: 100 }, TEST_OPTIONS),
      missing: runStressTest(input, { kind: "remove-satellite", satelliteId: "does-not-exist" }, TEST_OPTIONS),
    };
  }

  it("supports every test kind without mutating the active state", () => {
    const input = loadStoreScenario(GLOBAL_GROUND_NETWORK_SCENARIO_ID);
    const snapshot = JSON.parse(JSON.stringify(input)) as IntelligenceStateInput;
    const results = runAllKinds(input);
    expect(JSON.parse(JSON.stringify(input))).toEqual(snapshot);

    // Single ground-station removal: the hidden gateway carries all ground access.
    expect(results.station.applicable).toBe(true);
    expect(results.station.isolated).toBe(true);
    expect(results.station.after!.groundStations).toHaveLength(5);
    expect(results.station.after!.metrics.groundReachableSatellites).toBe(0);
    expect(results.station.deltas!.groundReachableSatellites).toBe(-2);
    expect(results.station.deltas!.activeLinks).toBe(-1);
    expect(results.station.deltas!.resilienceScore).toBeLessThan(0);
    expect(results.station.baseline!.satellites).not.toBe(input.satellites);
    expect(results.station.after!.satellites[0]).not.toBe(input.satellites[0]);
    const stationStages = results.station.propagation!.stages;
    expect(stationStages.map((stage) => stage.kind)).toEqual([
      "direct-failure",
      "network-disconnection",
      "coverage-loss",
    ]);
    expect(stationStages[0]!.affectedLinkIds).toContain("link-sg-demo-sat-10-gs-tokyo");
    expect(stationStages.every((stage) => stage.supported)).toBe(true);

    // Single satellite removal.
    expect(results.satellite.applicable).toBe(true);
    expect(results.satellite.after!.satellites).toHaveLength(11);
    expect(results.satellite.deltas!.groundReachableSatellites).toBe(-2);
    expect(results.satellite.deltas!.operationalSatellites).toBe(-1);
    expect(results.satellite.propagation!.stages[0]!.affectedNodeKeys).toEqual(["satellite:demo-sat-10"]);
    expect(results.satellite.propagation!.stages.map((stage) => stage.kind)).toContain("network-disconnection");

    // Link failure.
    expect(results.link.applicable).toBe(true);
    expect(results.link.propagation!.stages[0]!.affectedLinkIds).toEqual([results.link.spec.kind === "fail-link" ? results.link.spec.linkId : ""]);
    expect(results.link.after!.metrics.activeLinks).toBeLessThan(results.link.baseline!.metrics.activeLinks);
    expect(results.link.propagation!.stages.map((stage) => stage.kind)).toContain("direct-failure");

    // Multiple simultaneous failures.
    expect(results.multiple.applicable).toBe(true);
    expect(results.multiple.after!.satellites).toHaveLength(11);
    expect(results.multiple.after!.groundStations).toHaveLength(5);
    const multipleDirect = results.multiple.propagation!.stages[0]!;
    expect(multipleDirect.affectedNodeKeys).toEqual([
      "ground-station:gs-tokyo",
      "satellite:demo-sat-10",
    ]);
    expect(results.multiple.propagation!.stages.every((stage) => stage.kind !== "secondary-failure")).toBe(true);

    // Regional loss (ground stations assigned to Asia) equals Tokyo removal here.
    expect(results.regional.applicable).toBe(true);
    expect(results.regional.after!.groundStations).toHaveLength(5);
    expect(results.regional.propagation!.stages[0]!.affectedNodeKeys).toEqual(["ground-station:gs-tokyo"]);
    expect(results.regional.deltas!.groundReachableSatellites).toBe(-2);
    expect(results.station.applicable).toBe(true);

    // Percentage loss is deterministic and removes 9 of 18 sorted operational nodes at 50%.
    expect(results.percentage.applicable).toBe(true);
    expect(results.percentage.after!.satellites.length + results.percentage.after!.groundStations.length).toBe(9);
    expect(results.percentage.propagation!.stages[0]!.affectedNodeKeys).toHaveLength(9);
    const percentageAgain = runStressTest(input, { kind: "percentage-loss", percentage: 50 }, TEST_OPTIONS);
    expect(percentageAgain.after!.metrics).toEqual(results.percentage.after!.metrics);
    expect(percentageAgain.propagation).toEqual(results.percentage.propagation);

    // Capacity reduction halves ground-station capacities.
    expect(results.capacity.applicable).toBe(true);
    const baseStation = results.capacity.baseline!.groundStations.find((station) => station.id === "gs-tokyo")!;
    const afterStation = results.capacity.after!.groundStations.find((station) => station.id === "gs-tokyo")!;
    expect(afterStation.communicationCapacityMbps).toBeCloseTo(baseStation.communicationCapacityMbps * 0.5, 6);
    expect(results.capacity.propagation!.stages[0]!.kind).toBe("direct-failure");
    expect(results.capacity.propagation!.stages[0]!.evidence.join(" ")).toContain("capacity");

    // Demand increase raises allocated demand and creates measured capacity pressure.
    expect(results.demand.applicable).toBe(true);
    expect(results.demand.deltas!.servedDemandMbps).toBeGreaterThan(0);
    expect(results.demand.after!.metrics.totalAllocatedDemandMbps).toBeGreaterThan(
      results.demand.baseline!.metrics.totalAllocatedDemandMbps,
    );
    expect(results.demand.propagation!.stages.map((stage) => stage.kind)).toContain("capacity-shift");
    const demandStages = results.demand.propagation!.stages;
    expect(demandStages.find((stage) => stage.kind === "capacity-shift")!.evidence.join(" ")).toContain("utilization");
    expect(demandStages.some((stage) => stage.kind === "secondary-failure")).toBe(false);

    // Not-applicable targets are explicit and not reported as tested.
    expect(results.missing.applicable).toBe(false);
    expect(results.missing.reason).toContain("not present");
    expect(results.missing.after).toBeNull();
    expect(results.missing.deltas).toBeNull();
    expect(results.missing.propagation).toBeNull();
  });

  it("distinguishes genuine secondary failure from disconnection and capacity degradation", () => {
    const input = loadStoreScenario(DEFAULT_SCENARIO_ID);
    const baseline = evaluateHypotheticalState(input, TEST_OPTIONS);
    const after: HypotheticalStateEvaluation = JSON.parse(JSON.stringify(baseline)) as HypotheticalStateEvaluation;
    const targetSatellite = after.satellites.find((satellite) => satellite.id === "demo-sat-07")!;
    targetSatellite.status = "offline";
    const application: StressDraftApplication = {
      applicable: true,
      reason: null,
      label: "Synthetic secondary-failure classification check",
      affectedNodeKeys: ["ground-station:gs-tokyo"],
      affectedLinkIds: [],
      triggerRef: { kind: "ground-station", id: "gs-tokyo" },
      triggerLinkId: null,
      directChangeKind: "node-failure",
    };
    const chain = analyzeFailurePropagation(baseline, after, application);
    expect(chain.derivedFromCalculations).toBe(true);
    expect(chain.stages.every((stage) => stage.supported)).toBe(true);
    const secondary = chain.stages.find((stage) => stage.kind === "secondary-failure");
    expect(secondary).toBeDefined();
    expect(secondary!.affectedNodeKeys).toEqual(["satellite:demo-sat-07"]);
    const disconnection = chain.stages.find((stage) => stage.kind === "network-disconnection");
    expect(disconnection).toBeUndefined();
    expect(chain.limitations).toContain("No secondary-failure stage is shown unless a non-target node actually becomes unavailable");
  });

  it("enforces batch limits, reports progress, handles cancellation, and caps combinations", () => {
    const input = loadStoreScenario(GLOBAL_GROUND_NETWORK_SCENARIO_ID);
    const standard = createStandardStressSpecs(input);
    // 12 satellites + 6 stations + 3 active links + 6 regions with stations + 3 percentages + 2 capacity + 2 demand.
    expect(standard).toHaveLength(34);
    expect(new Set(standard.map((spec) => spec.id)).size).toBe(standard.length);

    const progress: number[] = [];
    const limited = runStressTestBatch(input, standard, {
      maxTests: 5,
      hypotheticalOptions: TEST_OPTIONS,
      onProgress: (event) => progress.push(event.completed),
    });
    expect(limited.requestedCount).toBe(34);
    expect(limited.results).toHaveLength(5);
    expect(limited.testedCount).toBe(5);
    expect(limited.notApplicableCount).toBe(0);
    expect(limited.skippedCount).toBe(29);
    expect(limited.complete).toBe(false);
    expect(limited.maxTests).toBe(5);
    expect(limited.limitationReason).toContain("first 5 of 34");
    expect(progress).toEqual([1, 2, 3, 4, 5]);

    let checks = 0;
    const definitelyCancelled = runStressTestBatch(input, standard, {
      maxTests: 60,
      hypotheticalOptions: TEST_OPTIONS,
      shouldCancel: () => {
        checks += 1;
        return checks > 3;
      },
    });
    expect(definitelyCancelled.results).toHaveLength(3);
    expect(definitelyCancelled.cancelled).toBe(true);
    expect(definitelyCancelled.complete).toBe(false);
    expect(definitelyCancelled.skippedCount).toBe(31);
    expect(definitelyCancelled.limitationReason).toContain("Cancelled after completing 3");

    const complete = runStressTestBatch(input, standard, {
      maxTests: 60,
      hypotheticalOptions: TEST_OPTIONS,
    });
    expect(complete.results).toHaveLength(34);
    expect(complete.testedCount).toBe(34);
    expect(complete.notApplicableCount).toBe(0);
    expect(complete.skippedCount).toBe(0);
    expect(complete.complete).toBe(true);
    expect(complete.cancelled).toBe(false);
    expect(complete.limitationReason).toBeNull();

    const withInvalid = runStressTestBatch(
      input,
      [{ kind: "remove-satellite", satelliteId: "missing" }, ...standard.slice(0, 1)],
      { maxTests: 10, hypotheticalOptions: TEST_OPTIONS },
    );
    expect(withInvalid.results).toHaveLength(2);
    expect(withInvalid.testedCount).toBe(1);
    expect(withInvalid.notApplicableCount).toBe(1);
    expect(withInvalid.complete).toBe(true);

    const pairLimit = 5;
    const pairs = createPairwiseFailureSpecs(input, pairLimit);
    expect(pairs.totalCombinations).toBe((18 * 17) / 2);
    expect(pairs.limit).toBe(pairLimit);
    expect(pairs.truncated).toBe(true);
    expect(pairs.specs).toHaveLength(pairLimit);
    expect(pairs.limitation).toContain("5 of 153");
    expect(pairs.specs.every((spec) => spec.kind === "multiple-failures")).toBe(true);
    const sortedKeys = pairs.specs.map((spec) => spec.id);
    expect(new Set(sortedKeys).size).toBe(pairLimit);
    expect(createPairwiseFailureSpecs(input, pairLimit)).toEqual(pairs);
    const defaultPairs = createPairwiseFailureSpecs(input);
    expect(defaultPairs.limit).toBe(DEFAULT_MAX_COMBINATION_TESTS);
    expect(defaultPairs.specs).toHaveLength(DEFAULT_MAX_COMBINATION_TESTS);
    expect(defaultPairs.truncated).toBe(true);

    const pairBatch = runStressTestBatch(input, pairs.specs, {
      maxTests: pairLimit,
      hypotheticalOptions: TEST_OPTIONS,
    });
    expect(pairBatch.results).toHaveLength(pairLimit);
    expect(pairBatch.complete).toBe(true);
    expect(pairBatch.testedCount).toBe(pairLimit);
    expect(pairBatch.results.every((result) => result.spec.kind === "multiple-failures")).toBe(true);
  });
});

describe("explainable recommendations grounded in the simulation", () => {
  it("generates deterministic, evidence-backed, tested and untested recommendations", () => {
    const input = loadStoreScenario(HIDDEN_BOTTLENECK_SCENARIO_ID);
    const snapshot = JSON.parse(JSON.stringify(input));
    const options = { ...TEST_OPTIONS, coverageStepDeg: 30 };
    const result = generateRecommendations(input, undefined, undefined, undefined, options);
    expect(JSON.parse(JSON.stringify(input))).toEqual(snapshot);
    expect(generateRecommendations(input, undefined, undefined, undefined, options)).toEqual(result);
    expect(result.recommendations.length).toBeGreaterThan(0);
    expect(result.testedCount).toBeGreaterThan(0);
    expect(result.untestedCount).toBeGreaterThan(0);
    expect(result.testedCount + result.untestedCount).toBe(result.recommendations.length);
    expect(result.limitations).toContain("not a guarantee");

    for (const recommendation of result.recommendations) {
      expect(recommendation.title.length).toBeGreaterThan(0);
      expect(recommendation.problem.length).toBeGreaterThan(0);
      expect(recommendation.evidence.length).toBeGreaterThan(0);
      expect(recommendation.proposedIntervention.length).toBeGreaterThan(0);
      expect(recommendation.expectedImprovement.length).toBeGreaterThan(0);
      expect(recommendation.tradeoffs.length).toBeGreaterThan(0);
      expect(recommendation.estimatedCost.note.length).toBeGreaterThan(0);
      if (recommendation.tested) {
        expect(recommendation.action).not.toBeNull();
        expect(recommendation.testResult).not.toBeNull();
        expect(recommendation.testResult!.tested).toBe(true);
        expect(recommendation.status).toBe(
          recommendation.testResult!.improved ? "tested-improvement" : "tested-no-improvement",
        );
        const independent = evaluateRecommendationAction(input, recommendation.action!, options);
        expect(independent).toEqual(recommendation.testResult);
        expect(recommendation.expectedImprovement).not.toContain("Not tested");
      } else {
        expect(recommendation.action).toBeNull();
        expect(recommendation.testResult).toBeNull();
        expect(recommendation.status).toBe("untested");
        expect(recommendation.expectedImprovement).toContain("Untested");
        expect(recommendation.estimatedCost.modeled).toBe(false);
        expect(recommendation.estimatedCost.amount).toBeNull();
      }
    }
    const improvement = result.recommendations.find((entry) => entry.status === "tested-improvement");
    expect(improvement).toBeDefined();
    const delta = improvement!.testResult!.delta;
    expect(
      (delta.resilienceScore ?? 0) > 0 ||
        delta.servedDemandMbps > 0 ||
        delta.groundReachableSatellites > 0 ||
        delta.activeLinks > 0 ||
        delta.unservedDemandMbps < 0,
    ).toBe(true);
    expect(improvement!.testResult!.after.groundReachableSatellites).toBeGreaterThanOrEqual(
      improvement!.testResult!.baseline.groundReachableSatellites,
    );
    const groundRecommendation = result.recommendations.find(
      (entry) => entry.action?.kind === "add-ground-station" && entry.status === "tested-improvement",
    );
    expect(groundRecommendation).toBeDefined();
    expect(groundRecommendation!.estimatedCost.modeled).toBe(true);
    expect(groundRecommendation!.estimatedCost.amount).toBeGreaterThan(0);
  });

  it("reports no tested improvement for an ineffective action and marks it tested-no-improvement", () => {
    const input = loadStoreScenario(HIDDEN_BOTTLENECK_SCENARIO_ID);
    const station = input.groundStations.find((entry) => entry.id === HIDDEN_BOTTLENECK_STATION_ID)!;
    const ineffective = evaluateRecommendationAction(
      input,
      {
        kind: "increase-capacity",
        node: { kind: "ground-station", id: station.id },
        addedCapacityMbps: 600,
        newCapacityMbps: station.communicationCapacityMbps + 600,
      },
      TEST_OPTIONS,
    );
    expect(ineffective.tested).toBe(true);
    expect(ineffective.improved).toBe(false);
    expect(ineffective.reason).toContain("No tested metric improved");
    expect(ineffective.delta.resilienceScore).toBe(0);
  });
});

describe("combined report cache and performance guards", () => {
  it("reuses cached reports for unchanged state and invalidates on material changes", () => {
    clearIntelligenceCache();
    const input = loadStoreScenario(DEFAULT_SCENARIO_ID);
    const options = { ...TEST_OPTIONS, includeRecommendations: false, coverageStepDeg: 30, dependencySampleStepDeg: 30 };
    const key = intelligenceCacheKey(input, options);
    expect(intelligenceCacheKey(input, options)).toBe(key);
    const first = getCachedIntelligenceReport(input, options);
    const second = getCachedIntelligenceReport(input, options);
    expect(second).toBe(first);
    expect(second.recommendations.recommendations).toEqual([]);
    expect(second.recommendations.testedCount).toBe(0);
    expect(second.scenarioId).toBeNull();

    const changed: IntelligenceStateInput = {
      ...input,
      simulationTimeSeconds: (input.simulationTimeSeconds ?? 0) + 1,
      satellites: input.satellites.map((satellite, index) =>
        index === 0
          ? {
              ...satellite,
              positionEciMeters: {
                x: satellite.positionEciMeters.x + 1_000_000,
                y: satellite.positionEciMeters.y,
                z: satellite.positionEciMeters.z,
              },
            }
          : satellite,
      ),
    };
    expect(intelligenceCacheKey(changed, options)).not.toBe(key);
    const third = getCachedIntelligenceReport(changed, options);
    expect(third).not.toBe(first);

    const empty = getCachedIntelligenceReport(
      { ...input, satellites: [], groundStations: [], links: [], failedLinkIds: [] },
      { ...options, includeRecommendations: false },
    );
    expect(empty.topology.nodes).toHaveLength(0);
    expect(empty.criticality.nodes).toHaveLength(0);
    const emptySeverityTotal = Object.values(empty.vulnerabilities.countsBySeverity).reduce(
      (sum, value) => sum + value,
      0,
    );
    expect(emptySeverityTotal).toBe(empty.vulnerabilities.vulnerabilities.length);
    expect(empty.recommendations.recommendations).toHaveLength(0);
    expect(empty.topology.fragmentation).toBeNull();
    expect(empty.topology.networkDensity).toBe(0);

    clearIntelligenceCache();
    const fresh = getCachedIntelligenceReport(input, options);
    expect(fresh).not.toBe(first);
    expect(fresh).toEqual(first);
  });
});

describe("scenario and Academy integration", () => {
  it("registers The Hidden Bottleneck with a real predefined disruption and verifiable comparison", () => {
    const scenario = createHiddenBottleneckScenario();
    expect(scenario.id).toBe(HIDDEN_BOTTLENECK_SCENARIO_ID);
    expect(createScenarioById(HIDDEN_BOTTLENECK_SCENARIO_ID)).toEqual(scenario);
    expect(scenario.advancedScenario).toBeDefined();
    const outage = scenario.advancedScenario!.schedule.find((entry) => entry.kind === "disruption");
    expect(outage).toBeDefined();
    expect(outage!.atSimSeconds).toBe(90);
    expect(outage!.event.type).toBe("GROUND_STATION_DISABLED");
    expect(scenario.groundStations.every((station) => station.communicationCapacityMbps === 600)).toBe(true);
  });

  it("fails the default Hidden Bottleneck run and passes after a pre-disruption intervention", () => {
    useSimulationStore.getState().loadScenario(HIDDEN_BOTTLENECK_SCENARIO_ID);
    useSimulationStore.getState().reset();
    for (let index = 0; index < 210; index += 1) useSimulationStore.getState().step();
    const defaultEnd = useSimulationStore.getState().simulationState;
    expect(defaultEnd.scenarioRun?.completed).toBe(true);
    expect(defaultEnd.scenarioRun?.firedScheduleIds).toEqual(["hidden-bottleneck-outage"]);
    expect(defaultEnd.groundStations.find((station) => station.id === HIDDEN_BOTTLENECK_STATION_ID)?.status).toBe("offline");
    expect(defaultEnd.metrics?.operationalGroundStations).toBe(5);
    expect(defaultEnd.metrics?.groundReachableSatellites).toBe(2);
    expect(defaultEnd.metrics?.activeLinks).toBe(6);
    const defaultEvaluation = evaluateScenarioObjectives(defaultEnd, scenarioOfHiddenBottleneck());
    expect(defaultEvaluation.objectives.some((entry) => entry.met !== true)).toBe(true);
    const defaultProgress = evaluateExperimentProgress(HIDDEN_BOTTLENECK_SCENARIO_ID, defaultEnd);
    expect(defaultProgress.steps.find((step) => step.id === "pre-disruption-intervention")?.complete).toBe(false);

    // Intervention run: add a backup station under AURORA-10 at T+30, before the T+90 outage.
    useSimulationStore.getState().loadScenario(HIDDEN_BOTTLENECK_SCENARIO_ID);
    useSimulationStore.getState().reset();
    for (let index = 0; index < 30; index += 1) useSimulationStore.getState().step();
    const before = useSimulationStore.getState().simulationState;
    const targetSatellite = before.satellites.find((satellite) => satellite.id === "demo-sat-10")!;
    const subpoint = eciToGeodetic(
      targetSatellite.positionEciMeters,
      before.epochUnixSeconds + before.simulationTimeSeconds,
    );
    const backup = createConfiguredGroundStation("gs-backup", {
      name: "Backup Gateway",
      latitudeRad: subpoint.latitudeRad,
      longitudeRad: subpoint.longitudeRad,
      altitudeMeters: 0,
      minimumElevationRad: degToRad(10),
      communicationRangeMeters: kmToMeters(2_600),
      communicationCapacityMbps: 600,
      region: "Asia",
    });
    const outcome = useSimulationStore.getState().addGroundStation(backup);
    expect(outcome.accepted).toBe(true);
    expect(useSimulationStore.getState().simulationState.eventHistory.some((record) => record.source === "user")).toBe(true);

    for (let index = 0; index < 180; index += 1) useSimulationStore.getState().step();
    const end = useSimulationStore.getState().simulationState;
    expect(end.scenarioRun?.completed).toBe(true);
    expect(end.groundStations).toHaveLength(7);
    expect(end.groundStations.find((station) => station.id === HIDDEN_BOTTLENECK_STATION_ID)?.status).toBe("offline");
    expect(end.metrics?.operationalGroundStations).toBe(6);
    expect(end.metrics?.groundReachableSatellites).toBeGreaterThanOrEqual(3);
    expect(end.metrics?.activeLinks).toBeGreaterThanOrEqual(7);
    expect(end.metrics?.unservedDemandMbps).toBe(0);
    const evaluation = evaluateScenarioObjectives(end, scenarioOfHiddenBottleneck());
    expect(evaluation.objectives.every((entry) => entry.met === true)).toBe(true);
    const progress = evaluateExperimentProgress(HIDDEN_BOTTLENECK_SCENARIO_ID, end);
    expect(progress.steps.find((step) => step.id === "pre-disruption-intervention")?.complete).toBe(true);
    expect(progress.steps.filter((step) => step.id !== "pre-disruption-intervention").every((step) => step.complete)).toBe(true);
  });

  it("connects scenario investigation prompts, guided tracks, and Academy concepts", () => {
    expect(getPrimaryTrackForScenario(HIDDEN_BOTTLENECK_SCENARIO_ID)?.id).toBe("advanced-hidden-bottleneck");
    const focusIds = listIntelligenceFocusScenarioIds();
    expect(focusIds).toContain(HIDDEN_BOTTLENECK_SCENARIO_ID);
    for (const scenarioId of focusIds) {
      const focus = getIntelligenceScenarioFocus(scenarioId);
      expect(focus).not.toBeNull();
      expect(focus!.prompts.length).toBeGreaterThanOrEqual(2);
      expect(focus!.suggestedStressTest.length).toBeGreaterThan(0);
      expect(focus!.summary.length).toBeGreaterThan(0);
    }
    expect(getIntelligenceScenarioFocus(HIDDEN_BOTTLENECK_SCENARIO_ID)?.suggestedTab).toBe("stress");

    const conceptIds = [
      "network-centrality",
      "articulation-points",
      "single-points-of-failure",
      "network-fragmentation",
      "infrastructure-dependencies",
      "redundancy",
      "vulnerability-assessment",
      "stress-testing",
      "failure-propagation",
      "bottleneck-analysis",
    ];
    for (const conceptId of conceptIds) {
      const entry = getExplanation(conceptId);
      expect(entry).not.toBeNull();
      expect(entry!.term.length).toBeGreaterThan(0);
      expect(entry!.definition.length).toBeGreaterThan(20);
      expect(entry!.whyItMatters.length).toBeGreaterThan(20);
      expect(entry!.inConflux.length).toBeGreaterThan(20);
      for (const relatedId of entry!.relatedIds ?? []) {
        expect(getExplanation(relatedId)).not.toBeNull();
      }
    }
    for (const interfaceId of [
      "intelligence-workspace",
      "intelligence-dependency-explorer",
      "intelligence-vulnerability-panel",
      "intelligence-stress-testing-panel",
      "intelligence-topology-view",
    ]) {
      const interfaceEntry = getInterfaceExplanation(interfaceId);
      expect(interfaceEntry).not.toBeNull();
      expect(interfaceEntry!.label.length).toBeGreaterThan(0);
      expect(interfaceEntry!.whatItDoes.length).toBeGreaterThan(20);
      expect(interfaceEntry!.simulationEffect.length).toBeGreaterThan(20);
      for (const conceptId of interfaceEntry!.conceptIds) {
        expect(getExplanation(conceptId)).not.toBeNull();
      }
      for (const term of interfaceEntry!.terminology) {
        expect(term.length).toBeGreaterThan(0);
      }
    }
  });

  it("identifies insufficient power reserves in The Solar Storm using live degraded satellite power", () => {
    useSimulationStore.getState().loadScenario("advanced-solar-storm");
    useSimulationStore.getState().reset();
    for (let index = 0; index < 180; index += 1) useSimulationStore.getState().step();
    const state = useSimulationStore.getState().simulationState;
    const input = inputFromState(state);
    const dependencies = analyzeDependencies(input);
    const criticality = assessCriticalInfrastructure(input, dependencies, TEST_OPTIONS);
    const vulnerabilities = assessVulnerabilities(input, dependencies, criticality, TEST_OPTIONS);
    const power = vulnerabilities.vulnerabilities.find((entry) => entry.category === "resource-reserves");
    expect(power).toBeDefined();
    expect(power!.name).toBe("Insufficient satellite power reserves");
    expect(power!.severity).toBe("medium");
    expect(power!.affectedNodeKeys).toContain("satellite:demo-sat-01");
    expect(power!.evidence[0]).toContain("Wh remaining");
    expect(power!.whyExists).toContain("energy-budget model");
    expect(state.satellites.filter((satellite) => satellite.status === "degraded").length).toBeGreaterThan(0);
  });
});

function scenarioOfHiddenBottleneck() {
  return createScenarioById(HIDDEN_BOTTLENECK_SCENARIO_ID).advancedScenario!;
}

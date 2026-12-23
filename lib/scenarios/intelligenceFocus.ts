/**
 * Scenario-specific investigation prompts for the Infrastructure Intelligence
 * workspace. Prompts reference analyses that already exist in the simulation
 * and intelligence modules; they do not script findings.
 */

import type { VulnerabilityCategory } from "@/types/intelligence";
import type { IntelligenceWorkspaceTab } from "@/types/intelligence";

export interface IntelligenceScenarioFocus {
  scenarioId: string;
  scenarioName: string;
  title: string;
  summary: string;
  prompts: string[];
  suggestedTab: IntelligenceWorkspaceTab;
  /** Optional vulnerability category to highlight in the assessment list. */
  highlightCategory?: VulnerabilityCategory;
  /** Optional stress-test recommendation shown as default guidance. */
  suggestedStressTest: string;
}

const FOCUS_BY_SCENARIO: Readonly<Record<string, IntelligenceScenarioFocus>> = {
  "advanced-solar-storm": {
    scenarioId: "advanced-solar-storm",
    scenarioName: "The Solar Storm",
    title: "Investigate power reserves",
    summary:
      "Check which satellites have low battery reserves and how that vulnerability can remove links and ground access under the current space-weather effects.",
    prompts: [
      "Open Vulnerability Assessment and look for Insufficient satellite power reserves.",
      "Compare current Wh with the operational threshold for the listed satellites.",
      "Run a satellite-removal stress test for a low-reserve satellite to see the consequence of losing it.",
    ],
    suggestedTab: "vulnerabilities",
    highlightCategory: "resource-reserves",
    suggestedStressTest: "Remove a low-reserve satellite in Stress Testing.",
  },
  "advanced-comms-crisis": {
    scenarioId: "advanced-comms-crisis",
    scenarioName: "The Global Communications Crisis",
    title: "Investigate overloaded routes and critical gateways",
    summary:
      "Find which routes exceed modeled capacity, which stations satellites depend on, and how restoring or reinforcing the Tokyo gateway changes the stressed outcome.",
    prompts: [
      "Open Vulnerability Assessment and inspect Capacity bottleneck findings and overloaded links.",
      "Use Dependency Explorer on a ground station to see which satellites depend on it.",
      "Stress test station removal and a demand increase, then compare resilience and unserved demand with the baseline.",
    ],
    suggestedTab: "vulnerabilities",
    highlightCategory: "capacity",
    suggestedStressTest: "Run a demand-increase or station-removal stress test.",
  },
  "advanced-congested-orbit": {
    scenarioId: "advanced-congested-orbit",
    scenarioName: "The Congested Orbit",
    title: "Investigate distribution and concentration",
    summary:
      "Inspect the network topology and dependency structure of the clustered constellation. Congestion indicators are density findings, not collision risk.",
    prompts: [
      "Open Network Topology to see component clusters, isolated nodes, and bridges.",
      "Use Critical Infrastructure to compare degree, betweenness, and removal consequences across the clustered satellites.",
      "Stress test removal of several cluster satellites to compare connectivity before and after.",
    ],
    suggestedTab: "topology",
    suggestedStressTest: "Run a percentage-loss stress test on operational infrastructure.",
  },
  "advanced-compound-failure": {
    scenarioId: "advanced-compound-failure",
    scenarioName: "The Compound Failure",
    title: "Inspect the causal chain and consequential losses",
    summary:
      "Use dependency and criticality evidence to explain which component losses matter most, then inspect a stress-test chain for supported direct, disconnection, capacity-shift, and coverage stages.",
    prompts: [
      "Run a stress test for the failed satellite or station and inspect the Failure propagation chain.",
      "Compare direct failure, network disconnection, and capacity shift stages; no secondary node failure is shown unless the recalculation supports it.",
      "Check Critical Infrastructure for bridges and articulation points created by the disruptions.",
    ],
    suggestedTab: "stress",
    suggestedStressTest: "Remove a currently failed component or test a bridge link failure.",
  },
  "advanced-hidden-bottleneck": {
    scenarioId: "advanced-hidden-bottleneck",
    scenarioName: "The Hidden Bottleneck",
    title: "Find the hidden gateway before the outage",
    summary:
      "Only one gateway has an active satellite path at the start. Use stress testing to confirm the bottleneck, add redundancy before T+00:01:30, and compare the stressed outcome.",
    prompts: [
      "Run station-removal stress tests or the pairwise combination sweep; look for the largest drop in ground-reachable satellites.",
      "Inspect the critical station in Critical Infrastructure and Dependency Explorer to see its dependent satellites.",
      "Add a ground station under a dependent satellite's footprint, add a satellite, or change station capacity/orbits before T+00:01:30.",
      "Play through the predefined Tokyo outage and compare the final results with the baseline in the Scenario panel.",
    ],
    suggestedTab: "stress",
    suggestedStressTest: "Run single station removals first; then test your added station by rerunning the same stress test.",
  },
};

export function getIntelligenceScenarioFocus(
  scenarioId: string | null | undefined,
): IntelligenceScenarioFocus | null {
  if (scenarioId === null || scenarioId === undefined) return null;
  return FOCUS_BY_SCENARIO[scenarioId] ?? null;
}

export function listIntelligenceFocusScenarioIds(): string[] {
  return Object.keys(FOCUS_BY_SCENARIO).sort();
}

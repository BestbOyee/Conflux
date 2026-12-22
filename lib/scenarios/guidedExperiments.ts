/**
 * Guided experiment tracks. Tracks reference existing scenario definitions in
 * the scenario registry; they do not duplicate scenario implementations.
 * Several named challenges share one engine scenario because they emphasize
 * different learning goals on the same physical setup.
 */

export interface GuidedExperimentTrack {
  id: string;
  title: string;
  subtitle: string;
  tag: string;
  scenarioId: string;
  destination: "simulation" | "analytics";
  analyticsTab?: "overview" | "optimize" | "design" | "compare";
  recommended?: boolean;
  shortDescription: string;
  learningObjective: string;
  instructions: string[];
  indicators: string[];
  completionCriteria: string[];
  explanation: string;
}

export const GUIDED_EXPERIMENT_TRACKS: readonly GuidedExperimentTrack[] = [
  {
    id: "missing-satellite",
    title: "The Missing Satellite",
    subtitle: "Experiment A · Guided track",
    tag: "Recommended",
    scenarioId: "experiment-missing-satellite",
    destination: "simulation",
    recommended: true,
    shortDescription:
      "Disable one satellite in a working constellation and trace what happens to its links and the surrounding network.",
    learningObjective:
      "See that a single component change spreads through links and paths, and that surviving satellites are not necessarily failed.",
    instructions: [
      "Select a satellite from the 3D scene or the Manage list.",
      "Open the Disruptions section and apply a satellite disable event, or disable it from its inspector.",
      "Inspect the affected links, consequences, and event history.",
      "Restore the satellite and compare the network with its initial state.",
    ],
    indicators: [
      "Active and failed links",
      "Satellites with a ground path",
      "Disconnected or ground-unreachable satellites",
      "Event direct effects and consequences",
    ],
    completionCriteria: [
      "Disable at least one satellite with a disruption event.",
      "Identify the active links removed by that failure.",
      "Check whether an alternate active path exists for affected satellites.",
      "Restore the satellite and compare the network before and after.",
    ],
    explanation:
      "A disabled satellite leaves the network graph. Links disappear because the graph is recalculated, not because of an animation. Surviving satellites remain operational; any lost ground access appears as an indirect consequence.",
  },
  {
    id: "broken-constellation",
    title: "The Broken Constellation",
    subtitle: "Challenge track · satellite loss",
    tag: "Challenge",
    scenarioId: "experiment-missing-satellite",
    destination: "simulation",
    shortDescription:
      "Test several satellites one at a time and look for the node whose loss removes the most network capability.",
    learningObjective:
      "Compare the impact of losing different satellites and explain why position and connectivity matter more than satellite count alone.",
    instructions: [
      "Try disabling different satellites one at a time.",
      "For each case, note removed active links and consequences.",
      "Restore the satellite, reset if needed, then test another.",
      "Decide which loss hurts the network most and explain your evidence.",
    ],
    indicators: [
      "Links lost per failed satellite",
      "Change in connected components",
      "Satellites without ground access",
    ],
    completionCriteria: [
      "Test at least two different satellite failures.",
      "Record which satellite removed the most active links.",
      "Restore the satellites and confirm links return only where visibility permits.",
    ],
    explanation:
      "The same engine scenario as Experiment A is used with a different investigative goal. Impact comes from the current orbital geometry and network graph, so the worst satellite can change with simulated time.",
  },
  {
    id: "ground-network-blackout",
    title: "The Ground Network Blackout",
    subtitle: "Experiment B · Guided track",
    tag: "Experiment B",
    scenarioId: "experiment-ground-blackout",
    destination: "simulation",
    shortDescription:
      "Shut down ground stations and observe which satellites lose their path to the ground segment.",
    learningObjective:
      "Understand geographic dependency: ground stations are gateways, and their loss can strand operational satellites.",
    instructions: [
      "Select a ground station in the scene or Manage list.",
      "Disable it from the station inspector or the Disruptions section.",
      "Inspect which satellites lose ground access and whether relay paths remain.",
      "Restore the station and check recreated links.",
    ],
    indicators: [
      "Operational ground stations",
      "Satellites losing ground access",
      "Inter-satellite links and connected components",
      "Unserved demand",
    ],
    completionCriteria: [
      "Disable at least one ground station with a disruption event.",
      "Identify satellites that lose a path to an operational station.",
      "Check whether another station supports any affected satellite.",
      "Restore the station and verify which links return.",
    ],
    explanation:
      "Disabling a station removes its direct satellite-ground links. Satellites without an alternate path to another operational station stay operational but become ground-unreachable consequences.",
  },
  {
    id: "communication-blackout",
    title: "The Communication Blackout",
    subtitle: "Challenge track · ground loss",
    tag: "Challenge",
    scenarioId: "experiment-ground-blackout",
    destination: "simulation",
    shortDescription:
      "Compare station outages across regions and find where a single ground failure isolates the most infrastructure.",
    learningObjective:
      "Reason about geographic redundancy and identify weak points in the ground segment.",
    instructions: [
      "Disable different ground stations one at a time.",
      "Watch satellites without a ground path and any component splits.",
      "Restore each station and try another region.",
      "Summarize which station loss has the widest effect and why.",
    ],
    indicators: [
      "Ground-reachable operational satellites",
      "Reachable ground stations",
      "Largest connected component size",
    ],
    completionCriteria: [
      "Test outages at two or more stations.",
      "Identify a station whose loss affects the most satellites.",
      "Restore the station and confirm the graph recovers where geometry allows.",
    ],
    explanation:
      "This challenge reuses Experiment B's scenario. It emphasizes comparison across regions rather than a single scripted outcome.",
  },
  {
    id: "capacity-crisis",
    title: "The Capacity Crisis",
    subtitle: "Experiment C · Guided track",
    tag: "Experiment C",
    scenarioId: "experiment-capacity-crisis",
    destination: "simulation",
    shortDescription:
      "Raise demand above capacity on a node, find the bottleneck, and then relieve it.",
    learningObjective:
      "Distinguish capacity overload from node failure and see how unserved demand appears and falls.",
    instructions: [
      "Select a satellite or ground station with active links.",
      "Set a higher demand in the Disruptions section.",
      "Inspect overloaded links and nodes and the unserved demand readout.",
      "Lower demand or move it to another node and compare with the baseline.",
    ],
    indicators: [
      "Unserved demand (Mbps)",
      "Overloaded links and nodes",
      "Link utilization",
      "Demand served fraction",
    ],
    completionCriteria: [
      "Increase demand so unserved demand becomes greater than zero.",
      "Identify at least one overloaded link or node.",
      "Reduce or relocate demand and observe unserved demand fall.",
      "Compare capacity and unserved demand with the baseline.",
    ],
    explanation:
      "Demand is allocated locally on each active link up to link and endpoint capacity. Overload creates unserved demand; in this phase it does not automatically fail other nodes.",
  },
  {
    id: "global-ground-network",
    title: "The Global Ground Network",
    subtitle: "Baseline sandbox",
    tag: "Baseline",
    scenarioId: "global-ground-network",
    destination: "simulation",
    shortDescription:
      "Explore the default 12-satellite constellation and six regional ground stations with live links.",
    learningObjective:
      "Build intuition for how orbital motion changes visible stations, active links, and ground paths over time.",
    instructions: [
      "Play and pause the simulation, or step one fixed second at a time.",
      "Select satellites and stations to inspect their links and visibility.",
      "Use the Layers panel to toggle orbits, links, connectivity, and coverage.",
      "Introduce a disruption when ready, or open a guided experiment.",
    ],
    indicators: [
      "Active links and connected components",
      "Operational satellites and stations",
      "Ground-reachable satellites",
      "Resilience overview metrics",
    ],
    completionCriteria: [
      "Identify how a satellite-ground link appears and disappears over time.",
      "Explain why visual proximity alone does not create a link.",
    ],
    explanation:
      "This is the application's default scenario. It uses the same engine, visibility rules, network model, and events as every experiment.",
  },
  {
    id: "design-resilient-constellation",
    title: "Design a Resilient Constellation",
    subtitle: "Experiment D · Design & optimization",
    tag: "Experiment D",
    scenarioId: "experiment-resilient-constellation",
    destination: "analytics",
    analyticsTab: "optimize",
    shortDescription:
      "Start with a reduced constellation and a limited budget, then design or optimize a configuration that meets coverage, connectivity, and disruption targets.",
    learningObjective:
      "Trade off coverage, connectivity, and disruption resilience under explicit budget and count constraints.",
    instructions: [
      "Open the Analysis workspace and review the baseline metrics and completion criteria.",
      "In Optimization, choose an objective and constraints, then run the optimizer.",
      "Inspect the best-found result and compare it with the baseline.",
      "Optionally open My Design, build a configuration, and compare it under the same tests.",
      "Apply a selected configuration to a separate working scenario to inspect it in 3D.",
    ],
    indicators: [
      "Simulated infrastructure cost versus budget",
      "Minimum sampled operational coverage",
      "Average ground-connected satellites",
      "Worst post-disruption resilience score",
    ],
    completionCriteria: [
      "Keep total simulated infrastructure cost within the 1,400 budget.",
      "Reach at least 30% minimum sampled operational geographic coverage over the observation window.",
      "Reach at least 36% average ground-connected operational satellites.",
      "Keep largest-component share at or above 18% across the observation window.",
      "Achieve at least 55 resilience score after the specified satellite-failure disruption.",
      "Compare your configuration with the optimizer recommendation under the same times and conditions.",
    ],
    explanation:
      "Candidate additions are evaluated with the real orbital, network, and disruption engines. The optimizer returns a heuristic best-found configuration, not a proof of global optimality.",
  },
  {
    id: "coverage-challenge",
    title: "The Coverage Challenge",
    subtitle: "Challenge track · coverage design",
    tag: "Challenge",
    scenarioId: "experiment-resilient-constellation",
    destination: "analytics",
    analyticsTab: "compare",
    shortDescription:
      "Focus on geographic coverage: find which additions raise sampled Earth coverage the most within the budget.",
    learningObjective:
      "Connect orbital geometry and ground-station placement to measured geographic coverage, and test coverage targets under budget limits.",
    instructions: [
      "Open Analysis → Overview and set the coverage definition and sampling grid you want to use.",
      "Use Design to test candidate satellites and stations against the budget.",
      "Use Optimize to search for the best feasible coverage improving configuration found.",
      "Open Compare to evaluate coverage, connectivity, and demand under the same sample times.",
    ],
    indicators: [
      "Operational geographic coverage",
      "Minimum sampled coverage",
      "Ground-network access coverage",
      "Simulated cost versus budget",
    ],
    completionCriteria: [
      "Evaluate at least one candidate coverage configuration within budget.",
      "Compare its sampled coverage with the baseline under the same coverage definition.",
      "Explain which addition gives the most coverage improvement per unit cost.",
    ],
    explanation:
      "This challenge uses Experiment D's scenario and candidate set with coverage as the primary emphasis. Coverage is sampled, not a continuous service guarantee.",
  },
];

const TRACKS_BY_ID = new Map(GUIDED_EXPERIMENT_TRACKS.map((track) => [track.id, track]));

export function getGuidedTrackById(id: string | null): GuidedExperimentTrack | null {
  return id === null ? null : (TRACKS_BY_ID.get(id) ?? null);
}

/** Primary track used for the live experiment ribbon in the simulation workspace. */
export function getPrimaryTrackForScenario(scenarioId: string): GuidedExperimentTrack | null {
  switch (scenarioId) {
    case "experiment-missing-satellite":
      return TRACKS_BY_ID.get("missing-satellite") ?? null;
    case "experiment-ground-blackout":
      return TRACKS_BY_ID.get("ground-network-blackout") ?? null;
    case "experiment-capacity-crisis":
      return TRACKS_BY_ID.get("capacity-crisis") ?? null;
    case "experiment-resilient-constellation":
      return TRACKS_BY_ID.get("design-resilient-constellation") ?? null;
    case "global-ground-network":
      return TRACKS_BY_ID.get("global-ground-network") ?? null;
    default:
      return null;
  }
}

export function getTracksForScenario(scenarioId: string): GuidedExperimentTrack[] {
  return GUIDED_EXPERIMENT_TRACKS.filter((track) => track.scenarioId === scenarioId);
}

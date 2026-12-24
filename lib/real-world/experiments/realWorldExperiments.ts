/**
 * Four guided experiments using real orbital data and the isolated Digital
 * Twin engine. Progress is evaluated only from recorded user actions
 * (RealWorldActivity); no simulated outcome is fabricated.
 */

import type {
  RealWorldActivity,
  RealWorldExperimentDefinition,
  RealWorldExperimentId,
  RealWorldExperimentProgress,
} from "@/types/realWorld";

export function createEmptyRealWorldActivity(): RealWorldActivity {
  return {
    inspectedNoradIds: [],
    categoriesExplored: [],
    searched: false,
    filtered: false,
    passPredictedFor: [],
    comparedRealIds: [],
    comparedDesign: false,
    comparedCustom: false,
    twinLoaded: false,
    twinDisableCount: 0,
    twinRestoreCount: 0,
    twinStepCount: 0,
  };
}

export const REAL_WORLD_EXPERIMENTS: readonly RealWorldExperimentDefinition[] = [
  {
    id: "rw-explore-infrastructure",
    title: "Explore Earth's Orbital Infrastructure",
    subtitle: "Real catalog · categories · orbital regimes",
    difficulty: "Starter",
    estimatedMinutes: 12,
    shortDescription:
      "Browse a catalog of real satellites, compare their orbital configurations and inspect their SGP4-calculated trajectories.",
    learningObjectives: [
      "Understand orbital altitude and how it relates to orbital period.",
      "Compare inclinations and recognize LEO, MEO, GEO and HEO orbital regimes.",
      "Explain the role of different satellite infrastructure categories.",
      "Distinguish sourced orbital elements from calculated and simulated values.",
    ],
    instructions: [
      "In the Catalog tab, search for a satellite or use the category filters to explore at least three different categories.",
      "Inspect at least three satellites and read their altitude, inclination, period, epoch and data provenance.",
      "Use the 3D scene to view each satellite's trajectory and compare how altitude and inclination change its path.",
      "Select at least two satellites in Compare to see altitude, inclination, period and coverage side by side.",
    ],
    setupAction: "Open Catalog & 3D",
    completionCriteria: [
      "Inspect at least 3 real satellites.",
      "Explore at least 3 satellite categories.",
      "Use search or category/orbit filtering.",
      "Record a comparison of at least 2 real satellites.",
    ],
    explanation:
      "Orbital altitude sets period: LEO satellites circle Earth in roughly 90–100 minutes, navigation MEO satellites take about 12 hours, and GEO satellites match Earth's rotation in about 24 hours. Inclination determines which latitudes a satellite passes over. Public orbital data tells you where a satellite should be, not what it is doing operationally.",
  },
  {
    id: "rw-predict-pass",
    title: "Predict the Next Satellite Pass",
    subtitle: "Observer geometry · elevation · azimuth",
    difficulty: "Starter",
    estimatedMinutes: 12,
    shortDescription:
      "Choose a real satellite and an observer location, calculate upcoming geometric passes and interpret rise, maximum elevation and set.",
    learningObjectives: [
      "Understand observer-relative satellite geometry in the local sky.",
      "Interpret elevation and azimuth.",
      "Understand pass windows, duration and the observer minimum elevation threshold.",
      "Recognize how orbital inclination and altitude affect visibility from a given latitude.",
    ],
    instructions: [
      "Select a satellite such as the ISS (ZARYA) or a weather satellite from the catalog.",
      "Open the Passes tab, choose an observer location and keep the minimum elevation at about 10°.",
      "Calculate upcoming passes and inspect the elevation-versus-time chart, sky path and timeline.",
      "Change observer latitude or choose a satellite with a different inclination, calculate passes for that satellite too, and compare the results.",
    ],
    setupAction: "Open Passes",
    completionCriteria: [
      "Inspect at least 1 real satellite.",
      "Calculate passes for at least 1 satellite.",
      "Calculate passes for at least 2 satellites so results can be compared.",
    ],
    explanation:
      "A pass happens when a satellite rises above your local horizon. Elevation is the angle above the horizon; azimuth is the compass direction. A high-inclination satellite can pass over high-latitude observers, whereas a low-inclination satellite stays near the equator. These are geometric passes calculated from SGP4 positions: clouds, terrain, buildings, sunlight and communication link budgets are not modeled.",
  },
  {
    id: "rw-real-orbits-hypothetical-networks",
    title: "Real Orbits, Hypothetical Networks",
    subtitle: "Digital Twin · assumed capabilities · disruption",
    difficulty: "Intermediate",
    estimatedMinutes: 18,
    shortDescription:
      "Load real satellites into an isolated Digital Twin simulation, assign hypothetical communication capabilities, add ground stations and observe a simulated disruption.",
    learningObjectives: [
      "Separate real orbital geometry from assumed communication capability.",
      "Understand how simulated network connectivity depends on range, elevation and ground stations.",
      "Observe how disabling one satellite changes simulated connectivity and coverage.",
      "Identify infrastructure dependencies and the value of redundancy.",
    ],
    instructions: [
      "In Compare, select at least two real satellites so the experiment knows which group to load.",
      "Open Digital Twin, load the selected real satellites and review the ASSUMED capability values and hypothetical ground stations.",
      "Run the existing CONFLUX network model for a few simulation steps and record active links, connected components and coverage.",
      "Disable one satellite in the twin and observe the change in simulated links and components.",
      "Restore or add redundancy, step the simulation again and compare outcomes.",
    ],
    setupAction: "Open Digital Twin",
    completionCriteria: [
      "Load real satellites into Digital Twin Mode.",
      "Run the Digital Twin simulation for at least 1 step.",
      "Disable at least 1 satellite in the isolated twin.",
      "Restore at least 1 satellite to test redundancy.",
    ],
    explanation:
      "The real orbital elements define where satellites are. Communication capacity, range, power and availability are ASSUMED values supplied for the experiment. When you disable a satellite, the simulation recomputes links and network components using the existing CONFLUX engine. The result describes the hypothetical network, not the real satellite system.",
  },
  {
    id: "rw-build-better-constellation",
    title: "Build a Better Constellation",
    subtitle: "Real configuration vs saved design vs custom orbit",
    difficulty: "Advanced",
    estimatedMinutes: 20,
    shortDescription:
      "Compare a real satellite group with a saved Engineering Design or a custom circular constellation and evaluate coverage, redundancy tradeoffs and model differences.",
    learningObjectives: [
      "Compare real infrastructure designs with engineering alternatives.",
      "Understand tradeoffs between altitude, inclination, plane count and coverage.",
      "Evaluate redundancy and constellation density using calculated metrics.",
      "Distinguish real-world observations from simplified simulation assumptions.",
    ],
    instructions: [
      "Select a group of at least two real satellites in Compare to establish the real-world baseline.",
      "Choose a saved CONFLUX design or define a custom circular constellation (satellite count, altitude, inclination, RAAN) and compare metrics.",
      "Increase the custom satellite count or adjust altitude/inclination and observe the geometric coverage and density changes.",
      "Load a candidate configuration into Digital Twin Mode or compare against a saved design, then explain which differences come from real orbital data and which come from assumptions.",
    ],
    setupAction: "Open Compare",
    completionCriteria: [
      "Compare at least 2 real satellites as a group.",
      "Generate a comparison against a saved CONFLUX design.",
      "Generate a comparison against a custom experimental configuration.",
    ],
    explanation:
      "Real-world configurations come with fixed orbital geometry and no public capability data. A design can change altitude to change coverage and period, use more satellites or planes for redundancy, and adjust inclination to favor different latitudes. Coverage comparisons are single-snapshot geometric calculations; the real satellites use SGP4 while saved/custom designs use CONFLUX's circular model, so model differences remain part of the comparison.",
  },
];

export function getRealWorldExperimentDefinition(
  id: RealWorldExperimentId,
): RealWorldExperimentDefinition | null {
  return REAL_WORLD_EXPERIMENTS.find((experiment) => experiment.id === id) ?? null;
}

interface CriterionSpec {
  id: string;
  label: string;
  detail: string;
  test: (activity: RealWorldActivity) => boolean;
}

const CRITERIA_BY_EXPERIMENT: Record<RealWorldExperimentId, CriterionSpec[]> = {
  "rw-explore-infrastructure": [
    {
      id: "inspect-three",
      label: "Inspect 3 real satellites",
      detail: "Select at least three satellites to inspect their orbital elements and provenance.",
      test: (activity) => activity.inspectedNoradIds.length >= 3,
    },
    {
      id: "explore-categories",
      label: "Explore 3 categories",
      detail: "Open satellites from at least three different categories.",
      test: (activity) => activity.categoriesExplored.length >= 3,
    },
    {
      id: "search-or-filter",
      label: "Search or filter the catalog",
      detail: "Use search or a category/orbit filter in the catalog.",
      test: (activity) => activity.searched || activity.filtered,
    },
    {
      id: "compare-two",
      label: "Compare 2 real satellites",
      detail: "Record at least two real satellites in the Compare workspace.",
      test: (activity) => activity.comparedRealIds.length >= 2,
    },
  ],
  "rw-predict-pass": [
    {
      id: "inspect-one",
      label: "Inspect a real satellite",
      detail: "Select a satellite to track from the catalog.",
      test: (activity) => activity.inspectedNoradIds.length >= 1,
    },
    {
      id: "predict-pass",
      label: "Calculate a pass prediction",
      detail: "Run pass prediction for a satellite and observer location.",
      test: (activity) => activity.passPredictedFor.length >= 1,
    },
    {
      id: "predict-two",
      label: "Compare passes for two satellites",
      detail: "Run pass prediction for at least two different satellites.",
      test: (activity) => activity.passPredictedFor.length >= 2,
    },
  ],
  "rw-real-orbits-hypothetical-networks": [
    {
      id: "twin-loaded",
      label: "Load Digital Twin Mode",
      detail: "Create an isolated Digital Twin from selected real satellites.",
      test: (activity) => activity.twinLoaded,
    },
    {
      id: "twin-step",
      label: "Run the twin simulation",
      detail: "Advance the existing CONFLUX engine by at least one step in Digital Twin Mode.",
      test: (activity) => activity.twinStepCount >= 1,
    },
    {
      id: "twin-disable",
      label: "Disable a satellite",
      detail: "Introduce a simulated single-satellite disruption in the twin.",
      test: (activity) => activity.twinDisableCount >= 1,
    },
    {
      id: "twin-restore",
      label: "Test redundancy",
      detail: "Restore or re-enable a satellite after disabling one.",
      test: (activity) => activity.twinRestoreCount >= 1,
    },
  ],
  "rw-build-better-constellation": [
    {
      id: "compare-real-group",
      label: "Compare a real group",
      detail: "Select at least two real satellites for the real-world baseline.",
      test: (activity) => activity.comparedRealIds.length >= 2,
    },
    {
      id: "compare-saved-design",
      label: "Compare with a saved design",
      detail: "Generate a comparison against a saved CONFLUX Engineering Design.",
      test: (activity) => activity.comparedDesign,
    },
    {
      id: "compare-custom",
      label: "Compare with a custom configuration",
      detail: "Generate a comparison against a custom circular experimental configuration.",
      test: (activity) => activity.comparedCustom,
    },
  ],
};

export function evaluateRealWorldExperiment(
  experimentId: RealWorldExperimentId,
  activity: RealWorldActivity,
): RealWorldExperimentProgress {
  const specs = CRITERIA_BY_EXPERIMENT[experimentId];
  const criteria = specs.map((spec) => ({
    id: spec.id,
    label: spec.label,
    detail: spec.detail,
    complete: spec.test(activity),
  }));
  const completedCount = criteria.filter((criterion) => criterion.complete).length;
  return {
    experimentId,
    criteria,
    completed: completedCount === criteria.length,
    completedCount,
    totalCount: criteria.length,
  };
}

export function evaluateAllRealWorldExperiments(
  activity: RealWorldActivity,
): Record<RealWorldExperimentId, RealWorldExperimentProgress> {
  return {
    "rw-explore-infrastructure": evaluateRealWorldExperiment("rw-explore-infrastructure", activity),
    "rw-predict-pass": evaluateRealWorldExperiment("rw-predict-pass", activity),
    "rw-real-orbits-hypothetical-networks": evaluateRealWorldExperiment(
      "rw-real-orbits-hypothetical-networks",
      activity,
    ),
    "rw-build-better-constellation": evaluateRealWorldExperiment(
      "rw-build-better-constellation",
      activity,
    ),
  };
}

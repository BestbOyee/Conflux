/**
 * Four guided sustainability experiments. Progress comes ONLY from recorded
 * user actions and real calculation results (SustainabilityActivity); no
 * simulated outcome is fabricated.
 */

import type {
  SustainabilityActivity,
  SustainabilityExperimentCriterion,
  SustainabilityExperimentDefinition,
  SustainabilityExperimentId,
  SustainabilityExperimentProgress,
} from "@/types/sustainability";

export function createEmptySustainabilityActivity(): SustainabilityActivity {
  return {
    inspectedObjectIds: [],
    categoriesExplored: [],
    regionsExplored: [],
    filtersUsed: false,
    densityAnalysisViewed: false,
    screeningRuns: 0,
    conjunctionInspectedIds: [],
    separationChartViewed: false,
    maneuverEvaluations: 0,
    maneuverImproved: false,
    maneuverSaved: false,
    sustainabilityRuns: 0,
    scenarioAssumptionEdited: false,
    policiesCompared: false,
    debrisEventsGenerated: 0,
    cleanupEvaluated: false,
    explanationsOpened: [],
  };
}

export const SUSTAINABILITY_EXPERIMENTS: readonly SustainabilityExperimentDefinition[] = [
  {
    id: "sus-crowded-orbit",
    title: "Experiment A — The Crowded Orbit",
    subtitle: "Orbital population · altitude and inclination · density",
    difficulty: "Starter",
    estimatedMinutes: 15,
    shortDescription:
      "Explore a selected orbital region in the real catalog or a clearly labeled hypothetical dataset. Investigate population, altitude distribution, inclination distribution, object categories and congestion patterns.",
    learningObjectives: [
      "Understand orbital regimes (LEO, MEO, GEO belt and high/elliptical orbits).",
      "Explore how orbital objects are distributed by altitude and inclination.",
      "Recognize why orbital space is not unlimited.",
      "Understand the difference between object count and actual collision risk.",
    ],
    instructions: [
      "Use the Orbital Environment tab. Load the real-world catalog or the clearly labeled hypothetical exploration population.",
      "Filter by an orbital region or altitude range and inspect at least three objects from at least two object categories.",
      "Open the Density Analysis to see altitude-shell and inclination-band counts calculated from the loaded objects.",
      "Compare the region counts and the density definition. Note that density is object count per modeled shell volume, not collision risk.",
    ],
    setupAction: "Load hypothetical crowded population",
    completionCriteria: [
      "Inspect at least 3 orbital objects.",
      "Explore at least 2 object categories.",
      "Explore at least 2 orbital regions.",
      "Apply a filter or region/altitude selection.",
      "Open the calculated density analysis.",
    ],
    explanation:
      "Earth orbit is usually described in altitude bands: LEO below 2,000 km, MEO between 2,000 km and the GEO belt, the GEO belt near 35,786 km, and high or highly elliptical orbits. A large object count does not by itself tell you collision risk: risk depends on where objects are at the same time, their relative velocity, tracking uncertainty and object size. Density in CONFLUX is a transparent count per modeled altitude-shell volume computed from the loaded objects only.",
  },
  {
    id: "sus-close-approach",
    title: "Experiment B — The Close Approach",
    subtitle: "SGP4 propagation · conjunctions · miss distance · uncertainty",
    difficulty: "Intermediate",
    estimatedMinutes: 20,
    shortDescription:
      "Select two orbital objects, propagate their trajectories, calculate their relative positions, identify closest approach, inspect miss distance and relative velocity, and examine the limitations of the analysis.",
    learningObjectives: [
      "Understand geometric conjunction screening.",
      "Interpret miss distance and relative velocity.",
      "Understand relative motion between orbiting objects.",
      "Recognize uncertainty and the lack of covariance in public catalog data.",
    ],
    instructions: [
      "In the Conjunctions tab, select at least two objects (for example two real catalog objects with similar altitude).",
      "Choose a screening interval, distance threshold and sample step, then run the screening calculation.",
      "Select a reported close approach and read the overview, relative geometry and technical limitations.",
      "Open the separation-distance-over-time analysis to see propagated separation before, at and after closest approach.",
    ],
    setupAction: "Open Conjunction Screening",
    completionCriteria: [
      "Run at least one conjunction screening calculation.",
      "Inspect at least one reported conjunction event.",
      "Open the calculated separation-over-time analysis.",
      "Read the screening limitations and uncertainty note (open the concept explanation).",
    ],
    explanation:
      "A conjunction is a predicted close approach, not a collision. SGP4 propagates both objects to the same time in the common CONFLUX ECI frame; miss distance is the length of relative position and relative velocity is the length of relative velocity. Public GP catalogs provide mean elements without covariance, so CONFLUX reports geometric screening only and never invents a collision probability. Element age, sampling resolution and propagation model error all affect the result.",
  },
  {
    id: "sus-avoid-collision",
    title: "Experiment C — Avoid the Collision",
    subtitle: "Impulsive maneuver · trajectory comparison · tradeoffs",
    difficulty: "Advanced",
    estimatedMinutes: 25,
    shortDescription:
      "Work with a hypothetical conjunction. Inspect the original trajectories, propose an impulsive maneuver, recalculate trajectories, compare the new miss distance and examine maneuver tradeoffs and mission impacts.",
    learningObjectives: [
      "Understand orbital maneuver concepts and velocity changes in the RTN frame.",
      "Explore how a small velocity change shifts a trajectory and miss distance.",
      "Recognize that avoidance maneuvers have operational consequences and resource costs.",
      "Distinguish simplified educational maneuvers from real operational planning.",
    ],
    instructions: [
      "Run a conjunction screening and open a candidate conjunction in the Avoidance Laboratory.",
      "Inspect the target object's current orbital state and choose a maneuver type.",
      "Set a small Δv and a maneuver time before closest approach, then evaluate the maneuver.",
      "Compare original and modified trajectories, miss distance change, orbit changes, coverage snapshot and assumed resource cost.",
      "Save the proposed configuration if useful; saving never changes catalog records or saved designs.",
    ],
    setupAction: "Open Avoidance Laboratory",
    completionCriteria: [
      "Evaluate at least one hypothetical maneuver.",
      "Evaluate a maneuver that increases the modeled miss distance.",
      "Save at least one proposed configuration.",
      "Read the maneuver model limitations.",
    ],
    explanation:
      "An impulsive maneuver changes a spacecraft's velocity at a chosen time. A small along-track change alters orbital period and timing, a radial change alters eccentricity and orbital rotation, and a cross-track change alters inclination. CONFLUX applies the impulse to the propagated state, converts it to a two-body orbit and recalculates closest approach over the same comparison interval. That is a documented simplified model, not flight software: real avoidance planning requires certified conjunction assessment, covariance, tracking updates, finite-burn modeling and mission constraints.",
  },
  {
    id: "sus-future-orbit",
    title: "Experiment D — The Future of Earth's Orbit",
    subtitle: "Scenario modeling · mitigation policies · tradeoffs",
    difficulty: "Advanced",
    estimatedMinutes: 25,
    shortDescription:
      "Create hypothetical orbital population scenarios. Set deployment assumptions, configure debris generation, select mitigation policies, run the model, compare multiple future scenarios and interpret sustainability metrics.",
    learningObjectives: [
      "Understand orbital sustainability and long-term debris mitigation.",
      "Explore how deployment, retirement, disposal, debris generation and removal assumptions interact.",
      "Compare mitigation policies transparently and recognize tradeoffs.",
      "Recognize that mean-field scenario models are not forecasts of the real orbital environment.",
    ],
    instructions: [
      "In the Sustainability tab, choose a starting population (loaded catalog counts or the clearly labeled hypothetical baseline).",
      "Adjust deployment, retirement, disposal, debris generation, lifetime and altitude-distribution assumptions.",
      "Run the scenario, then compare all four policy presets over the same baseline and duration.",
      "Open the metric definitions and read the included/excluded processes.",
      "Optional: evaluate the Clean Up Earth's Orbit challenge and compare your strategy with the no-intervention baseline.",
    ],
    setupAction: "Open Sustainability Modeling",
    completionCriteria: [
      "Edit at least one sustainability scenario assumption.",
      "Run at least one sustainability scenario.",
      "Compare multiple policy scenarios.",
      "Evaluate the Clean Up Earth's Orbit challenge.",
    ],
    explanation:
      "Long-term orbital evolution is much more complex than counting objects. CONFLUX uses a transparent annual accounting model: deployments, retirements, disposal compliance and delay, natural decay from lifetime assumptions, debris generation inputs and hypothetical removal missions. It excludes collisions derived from density, orbital propagation, drag, J2 and many other processes. Compare metric components and assumptions: there is no single universal sustainability score and no reliable forecast of the real future.",
  },
];

const DEFINITION_BY_ID = new Map(SUSTAINABILITY_EXPERIMENTS.map((experiment) => [experiment.id, experiment]));

export function sustainabilityExperimentDefinition(
  experimentId: SustainabilityExperimentId,
): SustainabilityExperimentDefinition {
  const definition = DEFINITION_BY_ID.get(experimentId);
  if (definition === undefined) throw new RangeError(`Unknown sustainability experiment "${experimentId}".`);
  return definition;
}

function criterion(
  id: string,
  label: string,
  detail: string,
  complete: boolean,
): SustainabilityExperimentCriterion {
  return { id, label, detail, complete };
}

export function evaluateSustainabilityExperiment(
  experimentId: SustainabilityExperimentId,
  activity: SustainabilityActivity,
): SustainabilityExperimentProgress {
  let criteria: SustainabilityExperimentCriterion[];
  switch (experimentId) {
    case "sus-crowded-orbit":
      criteria = [
        criterion(
          "inspect-three",
          "Inspect at least 3 orbital objects",
          "Open at least three object inspectors in the Orbital Environment tab.",
          activity.inspectedObjectIds.length >= 3,
        ),
        criterion(
          "categories-two",
          "Explore at least 2 object categories",
          "Inspect objects with at least two distinct categories.",
          activity.categoriesExplored.length >= 2,
        ),
        criterion(
          "regions-two",
          "Explore at least 2 orbital regions",
          "Use the region filter or inspect objects assigned to at least two regions.",
          activity.regionsExplored.length >= 2,
        ),
        criterion(
          "filter-used",
          "Apply a search, category, region or altitude filter",
          "Change a filter control in the Orbital Environment tab.",
          activity.filtersUsed,
        ),
        criterion(
          "density-viewed",
          "Open the calculated density analysis",
          "Open the density analysis panel; it computes counts per modeled shell volume from the loaded objects.",
          activity.densityAnalysisViewed,
        ),
      ];
      break;
    case "sus-close-approach":
      criteria = [
        criterion(
          "screening-run",
          "Run a conjunction screening calculation",
          "Use the screening form and run at least one screening calculation.",
          activity.screeningRuns >= 1,
        ),
        criterion(
          "conjunction-inspected",
          "Inspect a reported close approach",
          "Select a conjunction result and read its overview and relative geometry.",
          activity.conjunctionInspectedIds.length >= 1,
        ),
        criterion(
          "separation-series",
          "Open separation over time",
          "Calculate the separation-distance-over-time series around the closest approach.",
          activity.separationChartViewed,
        ),
        criterion(
          "limitations-read",
          "Read the screening limitations and uncertainty note",
          "Open the conjunction screening explanation dialog.",
          activity.explanationsOpened.includes("conjunction-screening"),
        ),
      ];
      break;
    case "sus-avoid-collision":
      criteria = [
        criterion(
          "maneuver-evaluated",
          "Evaluate at least one hypothetical maneuver",
          "Run a maneuver evaluation in the Avoidance Laboratory.",
          activity.maneuverEvaluations >= 1,
        ),
        criterion(
          "miss-distance-improved",
          "Evaluate a maneuver that increases the modeled miss distance",
          "A maneuver evaluation must show a positive miss-distance change versus the same-interval baseline.",
          activity.maneuverImproved,
        ),
        criterion(
          "proposal-saved",
          "Save a proposed configuration",
          "Use the Save proposal action; this only stores an isolated proposal.",
          activity.maneuverSaved,
        ),
        criterion(
          "limitations-read",
          "Read the maneuver model limitations",
          "Open the maneuver modeling explanation dialog.",
          activity.explanationsOpened.includes("orbital-maneuver"),
        ),
      ];
      break;
    case "sus-future-orbit":
    default:
      criteria = [
        criterion(
          "assumption-edited",
          "Edit at least one scenario assumption",
          "Change a deployment, retirement, disposal, debris or altitude-distribution input.",
          activity.scenarioAssumptionEdited,
        ),
        criterion(
          "scenario-run",
          "Run at least one sustainability scenario",
          "Run the long-term population model with your assumptions.",
          activity.sustainabilityRuns >= 1,
        ),
        criterion(
          "policies-compared",
          "Compare multiple policy scenarios",
          "Run the four-policy comparison over a shared baseline and duration.",
          activity.policiesCompared,
        ),
        criterion(
          "cleanup-evaluated",
          "Evaluate the Clean Up Earth's Orbit challenge",
          "Run an isolated cleanup strategy evaluation.",
          activity.cleanupEvaluated,
        ),
      ];
      break;
  }
  const completedCount = criteria.filter((entry) => entry.complete).length;
  return {
    experimentId,
    criteria,
    completed: completedCount === criteria.length,
    completedCount,
    totalCount: criteria.length,
  };
}

export function evaluateAllSustainabilityExperiments(
  activity: SustainabilityActivity,
): SustainabilityExperimentProgress[] {
  return SUSTAINABILITY_EXPERIMENTS.map((experiment) =>
    evaluateSustainabilityExperiment(experiment.id, activity),
  );
}

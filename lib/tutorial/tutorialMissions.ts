/**
 * CONFLUX Academy mission definitions.
 *
 * Missions reference real registered scenarios and real application controls.
 * They do not duplicate scenario logic or script outcomes. Each step targets a
 * real interface element and completes only when an evaluation condition on
 * live application state (or a real user action) is satisfied.
 */

import { MISSING_SATELLITE_EXPERIMENT_ID } from "@/lib/scenarios/disruptionExperiments";
import { GLOBAL_GROUND_NETWORK_SCENARIO_ID } from "@/lib/scenarios/globalGroundNetwork";
import { RESILIENT_CONSTELLATION_EXPERIMENT_ID } from "@/lib/scenarios/resilienceExperiment";
import type { TutorialCondition, TutorialMission, TutorialMissionId } from "@/types/tutorial";

const all = (...conditions: TutorialCondition[]): TutorialCondition => ({
  type: "all",
  conditions,
});

export const TUTORIAL_MISSIONS: readonly TutorialMission[] = [
  {
    id: "space-environment",
    order: 1,
    title: "Understanding the Space Environment",
    tagline: "Move around Earth, read an orbit, and inspect a satellite.",
    summary:
      "Learn how the 3D view works, what an orbit is, and how altitude, inclination, and period describe a satellite's path.",
    outcome:
      "You can navigate the 3D scene, select a satellite, and explain its orbit from the inspector.",
    estimatedMinutes: 4,
    entry: {
      route: "/simulation",
      workspaceMode: "simulation",
      inspectorTab: "inspect",
    },
    concepts: ["orbital-altitude", "orbital-inclination", "orbital-period"],
    completionSummary:
      "You read the 3D environment and tied orbital altitude, inclination, and period to real satellite data.",
    steps: [
      {
        id: "m1-rotate",
        missionId: "space-environment",
        title: "Rotate the globe",
        instruction: "Drag across the 3D scene to rotate your view of Earth.",
        detail:
          "The globe is the live orbital model, not a video. An orbit is the curved path a satellite follows around Earth; gravity keeps it on that path. CONFLUX uses circular two-body orbits.",
        target: { selectors: ["[data-tutorial-id='viewport']"], label: "3D viewport" },
        completion: { type: "viewport", interaction: "rotate" },
        completionMessage: "You rotated the 3D view.",
        hint: "Click or touch the globe and drag.",
        allowSkip: true,
      },
      {
        id: "m1-zoom",
        missionId: "space-environment",
        title: "Zoom the view",
        instruction: "Scroll or pinch over the scene to zoom in or out.",
        detail:
          "Zoom changes only the camera, not orbital motion. Every marker and link still comes from the simulation engine's current state.",
        target: { selectors: ["[data-tutorial-id='viewport']"], label: "3D viewport" },
        completion: { type: "viewport", interaction: "zoom" },
        completionMessage: "You zoomed the 3D view.",
        hint: "Use the scroll wheel, or pinch with two fingers.",
        allowSkip: true,
      },
      {
        id: "m1-time",
        missionId: "space-environment",
        title: "Control simulation time",
        instruction: "Change the time rate with the presets under the scene. Try 10× or 60×.",
        detail:
          "Orbital motion is driven by simulated time. Time rate changes how fast the clock runs, not the physics. Events apply once at their simulation time, and the timeline can scrub to recalculate the network at another simulated time.",
        target: {
          selectors: ["[data-tutorial-id='simulation-controls']"],
          label: "Simulation controls",
        },
        completion: { type: "parameter-change", parameter: "time-rate" },
        completionMessage: "Time rate changed.",
        hint: "Choose any time-rate preset such as 10× or 60×.",
        allowSkip: true,
      },
      {
        id: "m1-layers",
        missionId: "space-environment",
        title: "Show orbital paths",
        instruction: "Open Layers and toggle a layer, such as Orbital trajectories.",
        detail:
          "An orbital path is the track traced by a satellite. CONFLUX draws one sampled ring per distinct circular orbital plane. Layers are presentation only and never change the simulation.",
        target: {
          selectors: ["[data-tutorial-id='layer-controls-toggle']"],
          label: "Layers button",
        },
        completion: { type: "parameter-change", parameter: "layer-visibility" },
        completionMessage: "Visualization layer changed.",
        hint: "Open Layers at the top right of the scene, then toggle any layer.",
        allowSkip: true,
      },
      {
        id: "m1-select",
        missionId: "space-environment",
        title: "Select a satellite",
        instruction: "Select a satellite in the scene, or open Manage and choose one.",
        detail:
          "Each satellite is a node in the network. Its position comes from its orbital elements at the current simulated time.",
        target: {
          selectors: [
            "[data-tutorial-id='viewport']",
            "[data-tutorial-id='context-tab-manage']",
          ],
          label: "Satellite selection",
        },
        completion: { type: "selection", entityKind: "satellite" },
        completionMessage: "Satellite selected.",
        hint: "Click a satellite marker, or open Manage and pick a satellite from the list.",
        allowSkip: false,
      },
      {
        id: "m1-altitude",
        missionId: "space-environment",
        title: "Read the satellite inspector",
        instruction:
          "Open the Inspect tab, then open the altitude explanation in the satellite inspector.",
        detail:
          "Altitude is the height of a satellite above Earth's mean surface. Higher orbits have longer periods and move more slowly. CONFLUX uses a spherical Earth with mean radius 6,371 km.",
        explanationIds: ["orbital-altitude"],
        target: {
          selectors: [
            "[data-explain-id='orbital-altitude']",
            "[data-tutorial-id='context-tab-inspect']",
          ],
          label: "Satellite inspector",
        },
        completion: all(
          { type: "selection", entityKind: "satellite" },
          { type: "panel", inspectorTab: "inspect" },
          { type: "explanation-opened", explanationId: "orbital-altitude" },
        ),
        completionMessage: "You inspected orbital altitude.",
        hint: "Select a satellite, open Inspect, and open the altitude explanation.",
        allowSkip: true,
      },
      {
        id: "m1-orbit",
        missionId: "space-environment",
        title: "Relate inclination and period",
        instruction:
          "Open the inclination and orbital period explanations in the satellite inspector.",
        detail:
          "Inclination is the angle between the orbital plane and the equator: 0° is equatorial and 90° is polar. Orbital period is the time for one full orbit. CONFLUX uses circular two-body orbits.",
        explanationIds: ["orbital-inclination", "orbital-period"],
        target: {
          selectors: [
            "[data-explain-id='orbital-inclination']",
            "[data-explain-id='orbital-period']",
            "[data-tutorial-id='satellite-inspector']",
          ],
          label: "Satellite inspector",
        },
        completion: all(
          { type: "explanation-opened", explanationId: "orbital-inclination" },
          { type: "explanation-opened", explanationId: "orbital-period" },
        ),
        completionMessage: "You connected inclination and orbital period.",
        hint: "Open both the Inclination and Orbital period explanations.",
        allowSkip: true,
      },
    ],
  },
  {
    id: "build-network",
    order: 2,
    title: "Building the Network",
    tagline: "See how stations, line of sight, and links create connectivity.",
    summary:
      "Inspect ground stations, communication links, and connected components in the live network graph.",
    outcome:
      "You can explain why a link exists, why a node can be operational but disconnected, and how geography affects communication.",
    estimatedMinutes: 5,
    entry: {
      route: "/simulation",
      workspaceMode: "simulation",
      inspectorTab: "inspect",
      scenario: {
        scenarioId: GLOBAL_GROUND_NETWORK_SCENARIO_ID,
        policy: "if-no-ground-stations",
      },
    },
    linkedScenarioId: GLOBAL_GROUND_NETWORK_SCENARIO_ID,
    concepts: [
      "ground-stations",
      "line-of-sight",
      "communication-links",
      "network-connectivity",
      "connected-components",
    ],
    completionSummary:
      "You inspected a real satellite-ground link, a ground station, and the live connectivity graph.",
    steps: [
      {
        id: "m2-network",
        missionId: "build-network",
        title: "Open the Network tab",
        instruction:
          "In the Context panel, select the Network tab. On a small screen, tap Show first if the panel is collapsed.",
        detail:
          "The Network tab shows the live graph: active links, failed links, connected components, and which nodes can reach an operational ground station.",
        target: {
          selectors: ["[data-tutorial-id='context-tab-network']"],
          label: "Network tab",
        },
        completion: {
          type: "panel",
          route: "/simulation",
          workspaceMode: "simulation",
          inspectorTab: "network",
        },
        completionMessage: "Network tab open.",
        hint: "Select the Network tab in the Context panel.",
        allowSkip: false,
      },
      {
        id: "m2-link",
        missionId: "build-network",
        title: "Inspect a satellite-ground link",
        instruction: "In Network → Connections, select a satellite-ground link.",
        detail:
          "A communication link is a connection that can carry data between two nodes at the current simulated time. It exists only when line of sight is clear: the satellite is above the station's minimum elevation, within range, and the direct path does not pass through Earth. If the scenario enables inter-satellite links, relay links appear too.",
        explanationIds: ["communication-links", "line-of-sight"],
        target: {
          selectors: ["[data-tutorial-id='network-connections']"],
          label: "Network connections list",
        },
        completion: all(
          { type: "panel", inspectorTab: "network" },
          {
            type: "selection",
            entityKind: "communication-link",
            linkType: "satellite-ground",
          },
        ),
        completionMessage: "Satellite-ground link selected.",
        hint: "Scroll to Connections in the Network tab and choose a satellite-ground link.",
        allowSkip: true,
      },
      {
        id: "m2-station",
        missionId: "build-network",
        title: "Select a ground station",
        instruction:
          "Select a ground station in the scene, or open Manage and choose one under Ground stations.",
        detail:
          "A ground station is a facility on Earth that sends signals to satellites and receives their data. Its latitude and longitude determine which satellites pass above its horizon.",
        explanationIds: ["ground-stations"],
        target: {
          selectors: [
            "[data-tutorial-id='ground-station-manager']",
            "[data-tutorial-id='viewport']",
            "[data-tutorial-id='context-tab-manage']",
          ],
          label: "Ground station selection",
        },
        completion: { type: "selection", entityKind: "ground-station" },
        completionMessage: "Ground station selected.",
        hint: "Open Manage and choose a station under Ground stations if the 3D markers are hard to click.",
        allowSkip: false,
      },
      {
        id: "m2-ground",
        missionId: "build-network",
        title: "Read the ground station inspector",
        instruction:
          "Open the Inspect tab, then open the Ground stations explanation.",
        detail:
          "Ground stations are gateways between the space segment and users on Earth. Their location and minimum elevation angle control when a satellite is visible.",
        explanationIds: ["ground-stations"],
        target: {
          selectors: [
            "[data-explain-id='ground-stations']",
            "[data-tutorial-id='context-tab-inspect']",
          ],
          label: "Ground station inspector",
        },
        completion: all(
          { type: "selection", entityKind: "ground-station" },
          { type: "panel", inspectorTab: "inspect" },
          { type: "explanation-opened", explanationId: "ground-stations" },
        ),
        completionMessage: "Ground station concept checked.",
        hint: "Open Inspect for the selected station and open the Ground stations explanation.",
        allowSkip: true,
      },
      {
        id: "m2-links",
        missionId: "build-network",
        title: "Check line of sight and links",
        instruction:
          "In the inspector, open the Line of sight and Communication links explanations.",
        detail:
          "Line of sight means no part of Earth blocks the straight path between a satellite and a station. A link represents a permitted connection that can carry data. Geographic position changes which links exist at each simulated time.",
        explanationIds: ["line-of-sight", "communication-links"],
        target: {
          selectors: [
            "[data-explain-id='line-of-sight']",
            "[data-explain-id='communication-links']",
            "[data-tutorial-id='ground-station-inspector']",
          ],
          label: "Ground station inspector",
        },
        completion: all(
          { type: "explanation-opened", explanationId: "line-of-sight" },
          { type: "explanation-opened", explanationId: "communication-links" },
        ),
        completionMessage: "Line of sight and communication links checked.",
        hint: "Open both concept explanations from the inspector or the step card.",
        allowSkip: true,
      },
      {
        id: "m2-connectivity",
        missionId: "build-network",
        title: "Check network connectivity",
        instruction:
          "Return to the Network tab and open the Network connectivity and Connected components explanations. Compare connected and disconnected infrastructure.",
        detail:
          "Network connectivity describes whether nodes can reach an operational ground station through active links. Connected components are groups of nodes joined by active links. A node can stay operational but be disconnected from the ground; those are different states.",
        explanationIds: ["network-connectivity", "connected-components"],
        target: {
          selectors: [
            "[data-explain-id='network-connectivity']",
            "[data-tutorial-id='context-tab-network']",
          ],
          label: "Network inspector",
        },
        completion: all(
          { type: "panel", inspectorTab: "network" },
          { type: "explanation-opened", explanationId: "network-connectivity" },
          { type: "explanation-opened", explanationId: "connected-components" },
        ),
        completionMessage: "Network connectivity and components checked.",
        hint: "Open Network, then open both explanations. On a small screen, tap Show first if needed.",
        allowSkip: true,
      },
    ],
  },
  {
    id: "cause-disruption",
    order: 3,
    title: "Causing a Disruption",
    tagline: "Disable a real satellite and trace the consequences.",
    summary:
      "Use the real Experiment A scenario to disable a satellite, review the event history, and separate direct effects from network consequences.",
    outcome:
      "You can cause a controlled disruption and explain which changes were direct and which were indirect network consequences.",
    estimatedMinutes: 5,
    entry: {
      route: "/simulation",
      workspaceMode: "simulation",
      inspectorTab: "inspect",
      scenario: {
        scenarioId: MISSING_SATELLITE_EXPERIMENT_ID,
        policy: "always",
      },
    },
    linkedScenarioId: MISSING_SATELLITE_EXPERIMENT_ID,
    concepts: ["cascading-failures", "redundancy", "network-connectivity"],
    completionSummary:
      "You disabled a connected satellite, reviewed the real event record, and distinguished direct effects from indirect consequences.",
    steps: [
      {
        id: "m3-select",
        missionId: "cause-disruption",
        title: "Pick a satellite with an active link",
        instruction:
          "Select a satellite that has an active link. The 3D scene or the Manage list works.",
        detail:
          "Only existing active links can disappear. The Network tab lists active links if you want to choose a connected satellite first.",
        target: {
          selectors: [
            "[data-tutorial-id='viewport']",
            "[data-tutorial-id='context-tab-manage']",
          ],
          label: "Satellite selection",
        },
        completion: {
          type: "selection",
          entityKind: "satellite",
          requireActiveLink: true,
        },
        completionMessage: "A connected satellite is selected.",
        hint: "Choose a satellite with at least one active link. The Network tab shows which links are active.",
        simulationRequirement: {
          scenarioId: MISSING_SATELLITE_EXPERIMENT_ID,
          description: "This mission uses Experiment A — The Missing Satellite.",
        },
        allowSkip: false,
      },
      {
        id: "m3-disable",
        missionId: "cause-disruption",
        title: "Disable the satellite",
        instruction:
          "In the Inspect tab, click Disable satellite. You can also use Disruption controls → Disable satellite.",
        detail:
          "This sends a real SATELLITE_DISABLED event to the engine. The satellite stays on orbit but is marked offline and leaves the network graph. Direct effects are the immediate changes caused by your action.",
        target: {
          selectors: [
            "[data-tutorial-id='disable-selected-satellite']",
            "[data-tutorial-id='disruption-disable-satellite']",
          ],
          label: "Disable satellite control",
        },
        completion: {
          type: "disruption",
          kind: "satellite-disabled",
          requireAffectedLinks: true,
        },
        completionMessage: "The satellite is offline and its active links were removed.",
        hint: "The disabled satellite must have had at least one active link. If nothing completes, restore it, pick a connected satellite, and try again.",
        simulationRequirement: {
          scenarioId: MISSING_SATELLITE_EXPERIMENT_ID,
          description: "This mission uses Experiment A — The Missing Satellite.",
        },
        allowSkip: false,
      },
      {
        id: "m3-review",
        missionId: "cause-disruption",
        title: "Review the event",
        instruction:
          "In Event history, click the row for the disabled satellite. Compare Direct effects with Indirect consequences.",
        detail:
          "Direct effects are caused immediately by the failure, such as removed links. Indirect consequences are derived after the network graph is rebuilt: a surviving satellite may lose its ground path even though it is still operational.",
        target: {
          selectors: ["[data-tutorial-id='event-history']"],
          label: "Event history",
        },
        completion: {
          type: "event-reviewed",
          eventType: "SATELLITE_DISABLED",
          requireAffectedLinks: true,
        },
        completionMessage: "Event record reviewed.",
        hint: "Open the Inspect tab if needed, then click an event row in Event history.",
        simulationRequirement: {
          scenarioId: MISSING_SATELLITE_EXPERIMENT_ID,
          description: "This mission uses Experiment A — The Missing Satellite.",
        },
        allowSkip: false,
      },
      {
        id: "m3-cascade",
        missionId: "cause-disruption",
        title: "Distinguish direct and indirect effects",
        instruction:
          "Open the Cascading failures explanation. Then decide which effects were direct and which were network consequences.",
        detail:
          "Redundancy is spare capacity or an alternate path. In CONFLUX, disconnected surviving nodes remain operational. Capacity overload does not automatically fail other nodes; power depletion is the only automatic secondary failure.",
        explanationIds: ["cascading-failures", "redundancy"],
        target: {
          selectors: [
            "[data-explain-id='cascading-failures']",
            "[data-tutorial-id='event-history']",
          ],
          label: "Event history",
        },
        completion: { type: "explanation-opened", explanationId: "cascading-failures" },
        completionMessage: "Direct and indirect effects distinguished.",
        hint: "Open the Cascading failures explanation.",
        simulationRequirement: {
          scenarioId: MISSING_SATELLITE_EXPERIMENT_ID,
          description: "This mission uses Experiment A — The Missing Satellite.",
        },
        allowSkip: true,
      },
    ],
  },
  {
    id: "measure-resilience",
    order: 4,
    title: "Measuring Resilience",
    tagline: "Read coverage, connectivity, capacity, and the resilience score.",
    summary:
      "Compare pre-disruption and post-disruption performance in the Analysis workspace and learn what each metric measures, estimates, and means.",
    outcome:
      "You can explain each resilience component, read disconnected components and capacity, and interpret the CONFLUX score and baseline-relative P.",
    estimatedMinutes: 6,
    entry: {
      route: "/simulation",
      workspaceMode: "simulation",
      inspectorTab: "inspect",
      scenario: {
        scenarioId: MISSING_SATELLITE_EXPERIMENT_ID,
        policy: "unless-user-disruption",
      },
    },
    linkedScenarioId: MISSING_SATELLITE_EXPERIMENT_ID,
    concepts: [
      "resilience",
      "coverage",
      "network-connectivity",
      "connected-components",
      "communication-capacity",
      "baseline-performance",
      "infrastructure-availability",
    ],
    completionSummary:
      "You measured a real disruption with the engine's coverage, connectivity, capacity, availability, and resilience metrics.",
    steps: [
      {
        id: "m4-disrupt",
        missionId: "measure-resilience",
        title: "Create a before-and-after state",
        instruction:
          "Disable a satellite in The Missing Satellite. The engine records baseline metrics when the scenario loads.",
        detail:
          "Baseline metrics are captured at scenario load or reset. Your disruption changes the current snapshot, so later panels can compare pre-disruption and post-disruption performance.",
        target: {
          selectors: [
            "[data-tutorial-id='disable-selected-satellite']",
            "[data-tutorial-id='disruption-disable-satellite']",
            "[data-tutorial-id='viewport']",
          ],
          label: "Disable satellite control",
        },
        completion: { type: "disruption", kind: "satellite-disabled" },
        completionMessage: "A satellite failure is recorded; baseline metrics are preserved.",
        hint: "Select a satellite in the scene or Manage, then disable it. If the scenario was reloaded, a connected satellite works best.",
        simulationRequirement: {
          scenarioId: MISSING_SATELLITE_EXPERIMENT_ID,
          description: "This mission uses Experiment A — The Missing Satellite.",
        },
        allowSkip: false,
      },
      {
        id: "m4-analysis",
        missionId: "measure-resilience",
        title: "Open System Analysis",
        instruction:
          "Open Intelligence from the navigation, choose Resilience and Risk, and stay on the Overview tab.",
        detail:
          "System Analysis measures availability, connectivity, capacity, and coverage separately, then combines them into a CONFLUX-defined resilience score.",
        target: {
          selectors: [
            "[data-tutorial-id='env-nav-intelligence']",
            "[data-tutorial-id='nav-resilience']",
            "[data-tutorial-id='analytics-tab-overview']",
          ],
          label: "Intelligence → Resilience and Risk",
        },
        completion: {
          type: "panel",
          workspaceMode: "analysis",
          analyticsTab: "overview",
        },
        completionMessage: "System Analysis Overview open.",
        hint: "Open Intelligence in the navigation, then choose Resilience and Risk. On a small screen, open the menu first.",
        allowSkip: false,
      },
      {
        id: "m4-resilience",
        missionId: "measure-resilience",
        title: "Interpret the resilience score",
        instruction:
          "Open the Composite resilience score explanation and check its value in your scenario.",
        detail:
          "Resilience is a CONFLUX-defined analytical score from availability, connectivity, coverage, and demand served. It is not a universal engineering standard. Each component and weight is shown; missing metrics produce 'not measurable', not zero.",
        explanationIds: ["resilience"],
        target: {
          selectors: [
            "[data-explain-id='resilience']",
            "[data-tutorial-id='analytics-tab-overview']",
          ],
          label: "Composite resilience score card",
        },
        completion: all(
          { type: "panel", route: "/analytics" },
          { type: "explanation-opened", explanationId: "resilience" },
        ),
        completionMessage: "Resilience score interpreted.",
        hint: "Open the resilience explanation on the score card.",
        allowSkip: true,
      },
      {
        id: "m4-coverage",
        missionId: "measure-resilience",
        title: "Interpret coverage",
        instruction:
          "Open the Geographic coverage explanation. Check which coverage definition is used for score G.",
        detail:
          "Coverage is the fraction of sampled Earth points that meet a visibility rule. CONFLUX samples a latitude/longitude grid; it is a sampled estimate, not a continuous service guarantee.",
        explanationIds: ["coverage"],
        target: {
          selectors: ["[data-explain-id='coverage']"],
          label: "Coverage card",
        },
        completion: all(
          { type: "panel", route: "/analytics" },
          { type: "explanation-opened", explanationId: "coverage" },
        ),
        completionMessage: "Coverage metric interpreted.",
        hint: "Open the coverage explanation on the G · Coverage card.",
        allowSkip: true,
      },
      {
        id: "m4-connectivity",
        missionId: "measure-resilience",
        title: "Interpret connectivity and components",
        instruction:
          "Open the Network connectivity and Connected components explanations.",
        detail:
          "Network connectivity measures how many operational satellites can reach an operational ground station through active links. Connected components are groups of nodes joined by active links; more components or a smaller largest component means a more fragmented network.",
        explanationIds: ["network-connectivity", "connected-components"],
        target: {
          selectors: [
            "[data-explain-id='network-connectivity']",
            "[data-explain-id='connected-components']",
          ],
          label: "Connectivity card",
        },
        completion: all(
          { type: "panel", route: "/analytics" },
          { type: "explanation-opened", explanationId: "network-connectivity" },
          { type: "explanation-opened", explanationId: "connected-components" },
        ),
        completionMessage: "Connectivity and components interpreted.",
        hint: "Open both explanations on the C · Connectivity card.",
        allowSkip: true,
      },
      {
        id: "m4-capacity",
        missionId: "measure-resilience",
        title: "Interpret communication capacity",
        instruction:
          "Open the Communication capacity explanation. Compare served and unserved demand.",
        detail:
          "Capacity is the maximum modeled data rate of a link or node in Mbps. Demand is what users or tasks request. CONFLUX allocates offered demand locally up to capacity; unserved demand appears when capacity runs out.",
        explanationIds: ["communication-capacity"],
        target: {
          selectors: ["[data-explain-id='communication-capacity']"],
          label: "Capacity card",
        },
        completion: all(
          { type: "panel", route: "/analytics" },
          { type: "explanation-opened", explanationId: "communication-capacity" },
        ),
        completionMessage: "Capacity metric interpreted.",
        hint: "Open the capacity explanation on the B · Demand served card.",
        allowSkip: true,
      },
      {
        id: "m4-compare",
        missionId: "measure-resilience",
        title: "Compare before and after",
        instruction:
          "Open the Baseline-relative performance explanation. P compares current served demand with the baseline captured before the disruption.",
        detail:
          "A score is a snapshot. Baseline-relative performance P = served demand after ÷ baseline served demand compares served throughput after a disruption with the baseline; if baseline served demand is zero, P is undefined instead of invented.",
        explanationIds: ["baseline-performance"],
        target: {
          selectors: ["[data-explain-id='baseline-performance']"],
          label: "Baseline-relative performance",
        },
        completion: all(
          { type: "panel", route: "/analytics" },
          { type: "explanation-opened", explanationId: "baseline-performance" },
        ),
        completionMessage: "Pre- and post-disruption performance compared.",
        hint: "Open the baseline-relative performance explanation below the resilience score.",
        allowSkip: true,
      },
      {
        id: "m4-availability",
        missionId: "measure-resilience",
        title: "Check infrastructure availability",
        instruction: "Open the Infrastructure availability explanation.",
        detail:
          "Availability is the fraction of infrastructure that is operational. A node can be operational but disconnected; availability shows that it was not disabled, not that it is reachable.",
        explanationIds: ["infrastructure-availability"],
        target: {
          selectors: ["[data-explain-id='infrastructure-availability']"],
          label: "Availability card",
        },
        completion: all(
          { type: "panel", route: "/analytics" },
          { type: "explanation-opened", explanationId: "infrastructure-availability" },
        ),
        completionMessage: "Availability metric interpreted.",
        hint: "Open the availability explanation on the A · Availability card.",
        allowSkip: true,
      },
    ],
  },
  {
    id: "engineer-system",
    order: 5,
    title: "Engineering a Better System",
    tagline: "Inspect bottlenecks, run the optimizer, and compare designs.",
    summary:
      "Use Experiment D to examine constraints and bottlenecks, run a real optimization, compare alternatives, and evaluate resilience tradeoffs.",
    outcome:
      "You can explain the tradeoffs between cost, coverage, connectivity, redundancy, and capacity and evaluate whether a redesign is more resilient.",
    estimatedMinutes: 7,
    entry: {
      route: "/analytics",
      workspaceMode: "analysis",
      analyticsTab: "overview",
      scenario: {
        scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
        policy: "always",
      },
    },
    linkedScenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
    concepts: ["optimization", "bottlenecks", "resilience", "redundancy"],
    completionSummary:
      "You examined bottlenecks, ran the real optimizer, compared configurations under equivalent conditions, and evaluated the redesign.",
    steps: [
      {
        id: "m5-open-optimize",
        missionId: "engineer-system",
        title: "Open the Optimization workspace",
        instruction:
          "Open Optimization from Engineering, or use the Optimization switch above the panels, and keep the Optimize tab selected.",
        detail:
          "Optimization tests candidate changes in isolated copies of the simulation engine. The active simulation is not modified until you apply a configuration.",
        target: {
          selectors: [
            "[data-tutorial-id='env-nav-engineering']",
            "[data-tutorial-id='nav-optimization']",
            "[data-tutorial-id='workspace-switch-optimization']",
            "[data-tutorial-id='analytics-tab-optimize']",
          ],
          label: "Optimization Laboratory or Optimization switch",
        },
        completion: {
          type: "panel",
          workspaceMode: "optimization",
          analyticsTab: "optimize",
        },
        completionMessage: "Optimization workspace open.",
        hint: "Use Optimization in Engineering or the Optimization switch above the panels, then select the Optimize tab.",
        simulationRequirement: {
          scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
          description: "This mission uses Experiment D — Design a Resilient Constellation.",
        },
        allowSkip: false,
      },
      {
        id: "m5-constraints",
        missionId: "engineer-system",
        title: "Understand optimization and constraints",
        instruction:
          "Open the Optimization explanation. Then review the budget and constraints shown on this panel.",
        detail:
          "An objective is the goal the optimizer tries to improve. Constraints are limits it must respect, such as total simulated cost, maximum satellites, coverage targets, and required post-disruption score. Optimization searches for the best feasible configuration it can find with the available choices.",
        explanationIds: ["optimization"],
        target: {
          selectors: ["[data-explain-id='optimization']"],
          label: "Optimization controls",
        },
        completion: { type: "explanation-opened", explanationId: "optimization" },
        completionMessage: "Optimization objective and constraints reviewed.",
        hint: "Open the Optimization explanation on the Optimize panel.",
        simulationRequirement: {
          scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
          description: "This mission uses Experiment D — Design a Resilient Constellation.",
        },
        allowSkip: true,
      },
      {
        id: "m5-bottlenecks",
        missionId: "engineer-system",
        title: "Inspect bottlenecks",
        instruction:
          "Switch to Analysis, open the Bottlenecks tab, and open the Bottlenecks explanation. Find the top critical node or overloaded link.",
        detail:
          "A bottleneck is a node, link, or resource whose limits or position constrain performance. CONFLUX finds structural bottlenecks with hypothetical single-node removal and reports capacity bottlenecks separately.",
        explanationIds: ["bottlenecks"],
        target: {
          selectors: [
            "[data-explain-id='bottlenecks']",
            "[data-tutorial-id='analytics-tab-bottlenecks']",
            "[data-tutorial-id='workspace-switch-analysis']",
          ],
          label: "Bottlenecks tab",
        },
        completion: all(
          { type: "panel", route: "/analytics", analyticsTab: "bottlenecks" },
          { type: "explanation-opened", explanationId: "bottlenecks" },
        ),
        completionMessage: "Bottlenecks inspected.",
        hint: "Switch to Analysis, open Bottlenecks, then open the Bottlenecks explanation.",
        simulationRequirement: {
          scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
          description: "This mission uses Experiment D — Design a Resilient Constellation.",
        },
        allowSkip: true,
      },
      {
        id: "m5-back-optimize",
        missionId: "engineer-system",
        title: "Return to Optimize",
        instruction: "Switch to Optimization and keep Optimize selected to configure and run the search.",
        detail:
          "The baseline is the reduced Experiment D constellation. Candidate additions have simulated costs; the budget limits what can be chosen.",
        target: {
          selectors: [
            "[data-tutorial-id='analytics-tab-optimize']",
            "[data-tutorial-id='workspace-switch-optimization']",
          ],
          label: "Optimize tab",
        },
        completion: {
          type: "panel",
          route: "/analytics",
          workspaceMode: "optimization",
          analyticsTab: "optimize",
        },
        completionMessage: "Optimize tab open.",
        hint: "Switch to Optimization above the panels.",
        simulationRequirement: {
          scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
          description: "This mission uses Experiment D — Design a Resilient Constellation.",
        },
        allowSkip: false,
      },
      {
        id: "m5-run",
        missionId: "engineer-system",
        title: "Run the optimizer",
        instruction: "Click Run optimizer. Wait for the best-found result.",
        detail:
          "The deterministic greedy optimizer runs in a Web Worker. It returns a heuristic best-found configuration or reports that no feasible configuration was found; it is not a proof of global optimality.",
        target: {
          selectors: ["[data-tutorial-id='run-optimizer']"],
          label: "Run optimizer button",
        },
        completion: { type: "optimization", status: "completed" },
        completionMessage: "Optimizer result ready.",
        hint: "Keep the default constraints and click Run optimizer. If it reports no feasible solution, the mission still accepts the result so you can review why.",
        simulationRequirement: {
          scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
          description: "This mission uses Experiment D — Design a Resilient Constellation.",
        },
        allowSkip: false,
      },
      {
        id: "m5-open-compare",
        missionId: "engineer-system",
        title: "Open Compare",
        instruction: "Switch to Analysis and open Compare to compare configurations.",
        detail:
          "Comparison evaluates two configurations under the same epoch, sample times, weights, coverage settings, and disruption tests.",
        target: {
          selectors: [
            "[data-tutorial-id='analytics-tab-compare']",
            "[data-tutorial-id='workspace-switch-analysis']",
          ],
          label: "Compare tab",
        },
        completion: {
          type: "panel",
          route: "/analytics",
          analyticsTab: "compare",
        },
        completionMessage: "Compare tab open.",
        hint: "Switch to Analysis above the panels, then select Compare.",
        simulationRequirement: {
          scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
          description: "This mission uses Experiment D — Design a Resilient Constellation.",
        },
        allowSkip: false,
      },
      {
        id: "m5-compare-run",
        missionId: "engineer-system",
        title: "Compare alternatives",
        instruction:
          "Keep A as the current scenario and B as the optimizer best-found recommendation, then click Compare configurations.",
        detail:
          "Look at coverage, ground-connected fraction, resilience, and post-disruption score. A redesign is better only if it improves the goals you care about without violating constraints such as cost.",
        target: {
          selectors: [
            "[data-tutorial-action='run-comparison']",
            "[data-tutorial-id='analytics-tab-compare']",
          ],
          label: "Compare configurations button",
        },
        completion: all(
          { type: "panel", route: "/analytics", analyticsTab: "compare" },
          { type: "action", action: "run-comparison" },
        ),
        completionMessage: "Comparison complete.",
        hint: "If B does not list the optimizer recommendation, choose two configurations manually. Then click Compare configurations.",
        simulationRequirement: {
          scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
          description: "This mission uses Experiment D — Design a Resilient Constellation.",
        },
        allowSkip: false,
      },
      {
        id: "m5-evaluate",
        missionId: "engineer-system",
        title: "Evaluate the redesign",
        instruction:
          "Read the comparison deltas and open the Resilience explanation.",
        detail:
          "Tradeoffs: more satellites can improve coverage and redundancy but raise cost; ground stations improve ground access; capacity upgrades can relieve demand bottlenecks. No single metric captures every goal, and the optimizer result is best-found, not a guarantee.",
        explanationIds: ["resilience"],
        target: {
          selectors: [
            "[data-explain-id='resilience']",
            "[data-tutorial-id='analytics-tab-compare']",
          ],
          label: "Comparison results",
        },
        completion: all(
          { type: "panel", route: "/analytics", analyticsTab: "compare" },
          { type: "explanation-opened", explanationId: "resilience" },
        ),
        completionMessage: "Redesign evaluated with resilience tradeoffs.",
        hint: "Read the metric deltas and open the Resilience explanation on the Compare panel.",
        simulationRequirement: {
          scenarioId: RESILIENT_CONSTELLATION_EXPERIMENT_ID,
          description: "This mission uses Experiment D — Design a Resilient Constellation.",
        },
        allowSkip: false,
      },
    ],
  },
];

export const TUTORIAL_MISSION_IDS: readonly TutorialMissionId[] = TUTORIAL_MISSIONS.map(
  (mission) => mission.id,
);

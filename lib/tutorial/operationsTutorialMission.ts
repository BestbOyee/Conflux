/**
 * Short guided Operations Control tutorial mission. Each step completes only
 * from a real selection, a real accepted operations action recorded by the UI,
 * or real simulated time progress. It is kept separate from the original five
 * Academy missions so existing mission IDs and progress remain compatible.
 */

import { GLOBAL_GROUND_NETWORK_SCENARIO_ID } from "@/lib/scenarios/globalGroundNetwork";
import type { TutorialMission } from "@/types/tutorial";

export const OPERATIONS_TUTORIAL_MISSION: TutorialMission = {
  id: "operations-control",
  order: 6,
  title: "Operations Control Essentials",
  tagline: "Inspect assets, plan a mission, schedule an event, and respond to a warning.",
  summary:
    "Learn the operational loop: inspect the live network, create a measurable mission, schedule an operational event, advance simulated time, respond to a warning, and evaluate mission results from real data.",
  outcome:
    "You can operate the network over simulated time, understand scheduled events, test an intervention, and read a mission evaluation.",
  estimatedMinutes: 6,
  entry: {
    route: "/operations",
    workspaceMode: "operations",
    scenario: { scenarioId: GLOBAL_GROUND_NETWORK_SCENARIO_ID, policy: "always" },
  },
  linkedScenarioId: GLOBAL_GROUND_NETWORK_SCENARIO_ID,
  concepts: ["operations-control", "mission-planning", "resource-allocation"],
  completionSummary:
    "You selected infrastructure, created a mission, scheduled an event, advanced simulated time, applied a tested intervention, and evaluated mission performance using real simulation state.",
  steps: [
    {
      id: "ops-inspect",
      missionId: "operations-control",
      title: "Inspect infrastructure status",
      instruction: "Select any satellite in the 3D Operations viewport, or choose one from the Assets tab.",
      detail:
        "Operations Control reuses the live simulation. Each marker shows an actual satellite or ground station from the network model. Selecting an asset opens its operational profile.",
      target: {
        selectors: ["[data-tutorial-id='operations-viewport']", "[data-tutorial-id='operations-tab-assets']"],
        label: "Operations 3D viewport or Assets tab",
      },
      completion: {
        type: "all",
        conditions: [
          { type: "panel", route: "/operations" },
          { type: "selection", entityKind: "satellite" },
        ],
      },
      completionMessage: "You inspected a real satellite in the operations network.",
      hint: "Click a satellite marker in the 3D scene, or open Assets and select a satellite row.",
      allowSkip: false,
    },
    {
      id: "ops-create-mission",
      missionId: "operations-control",
      title: "Create a mission",
      instruction: "Open the Missions tab and create a mission from any template or custom configuration.",
      detail:
        "A mission is a set of measurable objectives evaluated against telemetry from the running simulation. It is never marked successful because you clicked a button.",
      target: {
        selectors: ["[data-tutorial-id='operations-tab-missions']"],
        label: "Missions tab",
      },
      completion: {
        type: "all",
        conditions: [
          { type: "panel", route: "/operations" },
          { type: "action", action: "create-mission" },
        ],
      },
      completionMessage: "You created a real operational mission.",
      hint: "In the Missions tab, pick a template, give the mission a name, and select Create mission.",
      allowSkip: false,
    },
    {
      id: "ops-schedule-event",
      missionId: "operations-control",
      title: "Schedule an operational event",
      instruction: "Open Schedule and schedule a future event, such as a satellite maintenance window or a deactivation.",
      detail:
        "Scheduled events store simulated time, parameters, and validation state. They execute once when the simulation reaches their time, in chronological order with deterministic tie-breaking.",
      target: {
        selectors: ["[data-tutorial-id='operations-tab-schedule']"],
        label: "Schedule tab",
      },
      completion: {
        type: "all",
        conditions: [
          { type: "panel", route: "/operations" },
          { type: "action", action: "schedule-event" },
        ],
      },
      completionMessage: "You scheduled an event that will run on simulated time.",
      hint: "In Schedule, choose an event type and target, then select Schedule event.",
      allowSkip: false,
    },
    {
      id: "ops-advance-time",
      missionId: "operations-control",
      title: "Advance simulation time",
      instruction: "Use the time controls above the viewport to resume or step the simulation forward.",
      detail:
        "Operational events run on simulated time, not wall-clock time. Pause stops progression; acceleration changes only how fast simulated time advances.",
      target: {
        selectors: ["[data-tutorial-id='operations-time-controls']"],
        label: "Operations time controls",
      },
      completion: {
        type: "all",
        conditions: [
          { type: "panel", route: "/operations" },
          { type: "action", action: "advance-time" },
        ],
      },
      completionMessage: "Simulated time advanced.",
      hint: "Select Play above the viewport, or use the step-forward control.",
      allowSkip: false,
    },
    {
      id: "ops-respond-warning",
      missionId: "operations-control",
      title: "Respond to a resource warning",
      instruction:
        "Open Decision Support. If a warning is listed, test a proposed intervention in isolation, then apply it if supported. If no warning is listed, first schedule a demand increase (for example 1,200 Mbps general on a station) or a station maintenance window, advance time, then return and respond.",
      detail:
        "Warnings come from deterministic rules over the current state. Testing clones the state into an isolated engine and never changes the active simulation. Applying changes the active run only after you confirm it. To create a real resource warning, schedule a demand increase on a ground station in Schedule and advance time.",
      target: {
        selectors: ["[data-tutorial-id='operations-tab-support']"],
        label: "Decision Support tab",
      },
      completion: {
        type: "all",
        conditions: [
          { type: "panel", route: "/operations" },
          { type: "action", action: "respond-warning" },
        ],
      },
      completionMessage: "You tested and applied an intervention through Decision Support.",
      hint: "In Decision Support, select Test on a recommendation, review the tested outcome, then select Apply. If no recommendations appear, schedule a demand increase or station maintenance first and advance simulated time.",
      allowSkip: false,
    },
    {
      id: "ops-evaluate-mission",
      missionId: "operations-control",
      title: "Evaluate mission performance",
      instruction: "Return to Missions and select Evaluate on your mission to inspect measured results.",
      detail:
        "Evaluation compares mission conditions with the recorded operational telemetry, current network state, and scheduled events. Unmet conditions are listed with their measured values.",
      target: {
        selectors: ["[data-tutorial-id='operations-tab-missions']"],
        label: "Missions tab",
      },
      completion: {
        type: "all",
        conditions: [
          { type: "panel", route: "/operations" },
          { type: "action", action: "evaluate-mission" },
        ],
      },
      completionMessage: "You evaluated a mission against real simulation data.",
      hint: "In Missions, select Evaluate on your mission.",
      allowSkip: false,
    },
  ],
};

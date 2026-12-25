/**
 * Four Phase 14 guided experiments using actual agent runtime state, decisions,
 * messages, tasks, approvals, and isolated policy comparison results.
 */

import type {
  AgentExperimentId,
  AgentRuntimeSnapshot,
  AutonomyActivity,
  AutonomyExperimentCriterion,
  AutonomyExperimentDefinition,
  AutonomyExperimentProgress,
  AutonomyTutorialStep,
  PolicyComparisonResult,
} from "@/types/agents";

export const AUTONOMY_EXPERIMENTS: readonly AutonomyExperimentDefinition[] = [
  {
    id: "aut-autonomous-constellation",
    title: "Experiment A — The Autonomous Constellation",
    subtitle: "Create satellite and ground-station agents and observe coordination",
    difficulty: "Starter",
    estimatedMinutes: 8,
    shortDescription:
      "Create a network of satellite and ground-station agents, assign objectives, start simulated operations, and inspect how agents communicate during normal operations.",
    learningObjectives: [
      "Understand what an autonomous agent observes and controls.",
      "Explore decentralized coordination through modeled agent messages.",
      "Understand the difference between individual and shared objectives.",
      "Investigate how communication paths and capacity affect coordination.",
    ],
    instructions: [
      "Open the Autonomy Laboratory or Agent Configuration and create or configure at least one satellite and one ground-station agent.",
      "Confirm that agents are assigned to actual satellites and ground stations in the active simulation.",
      "Create or keep mission tasks, select a decision policy, and choose an autonomy level.",
      "Start the simulation and let one decision cycle complete.",
      "Open Decision Analysis and inspect an agent decision, its observations, candidate actions, and messages.",
    ],
    setupAction: "Initialize default agents and tasks for the active scenario",
    completionCriteria: [
      "At least one agent created or configured for the active simulation.",
      "At least two agent types are present, including satellite and ground-station coverage when the scenario has them.",
      "At least one mission task exists.",
      "At least one agent message is delivered through the modeled network.",
      "At least one agent decision is recorded and inspected.",
    ],
    explanation:
      "Autonomous coordination is not a single central controller. Each agent observes a local part of the simulation, shares selected information through modeled communication paths, and acts through the same simulation controls a human operator uses.",
  },
  {
    id: "aut-network-under-disruption",
    title: "Experiment B — The Network Under Attack",
    subtitle: "Detect and coordinate recovery from a simulated infrastructure disruption",
    difficulty: "Intermediate",
    estimatedMinutes: 10,
    shortDescription:
      "A simulated satellite failure, ground-station outage, and demand increase affect the network. Observe how agents detect failure, exchange alerts, and coordinate supported recovery. This is an infrastructure disruption, not cyberattack instructions.",
    learningObjectives: [
      "Understand distributed failure detection.",
      "Explore communication delays and disconnected agents.",
      "Investigate network recovery through existing simulation events.",
      "Understand why authority and approval rules matter during disruptions.",
    ],
    instructions: [
      "Use the Autonomy Laboratory disruption setup to apply a simulated satellite failure and ground-station outage to the active simulation.",
      "Start or resume the simulation with agents at Supervised or Constrained autonomy.",
      "Inspect messages for failure alerts, recovery requests, and mission assignments.",
      "In Decision Analysis, inspect how recovery actions are proposed or held for approval.",
      "Approve a pending high-impact recovery action and inspect the measured result.",
    ],
    setupAction: "Apply the simulated multi-stage disruption scenario",
    completionCriteria: [
      "A simulated disruption is observed by the runtime.",
      "Agents record decisions after the disruption.",
      "At least one coordination message is delivered or fails because of network conditions.",
      "A task is completed or recovery is inspected in Decision Analysis.",
      "An approval is resolved or an override is recorded.",
    ],
    explanation:
      "Failures propagate through dependencies. Agents must first observe local effects, then communicate through links that may themselves be degraded. Recovery actions are limited to events the simulation models as repairable and are checked by approval rules.",
  },
  {
    id: "aut-bandwidth-allocation",
    title: "Experiment C — Who Gets the Bandwidth?",
    subtitle: "Compare policies when demand exceeds capacity",
    difficulty: "Intermediate",
    estimatedMinutes: 10,
    shortDescription:
      "Apply a simulated demand surge, run the same disruption sequence under different agent policies, and compare how demand reduction, allocation policy changes, and communication choices affect unserved demand.",
    learningObjectives: [
      "Understand resource allocation under constrained capacity.",
      "Explore competing objectives and policy tradeoffs.",
      "Understand priority, proportional, and throughput allocation options.",
      "Measure mission performance and unserved demand from actual simulation state.",
    ],
    instructions: [
      "Use the Autonomy Laboratory to apply the demand-surge setup. The operations layer must be active for allocation policies.",
      "Run Policy Comparison with the four default policies under the same scenario and event sequence.",
      "Compare decisions, pending approvals, unserved demand, and active links across runs.",
      "Inspect a ground-station or network agent decision that reduces nonessential demand or changes the allocation policy.",
      "Record which policy served the most demand and which used the most illustrative resources.",
    ],
    setupAction: "Apply the simulated demand surge and prepare allocation policies",
    completionCriteria: [
      "The operations layer is active or a demand surge was applied.",
      "A policy comparison with at least two policies was run under identical conditions.",
      "At least one ground-station or network decision is recorded.",
      "At least one resource message exists between agents.",
    ],
    explanation:
      "Bandwidth is a shared finite resource. Priority allocation protects selected classes, proportional allocation spreads shortfall, and throughput allocation favors high-throughput links. Agents can also reduce general demand, which changes the problem instead of only dividing capacity.",
  },
  {
    id: "aut-human-vs-autonomous",
    title: "Experiment D — Human Versus Autonomous Mission Control",
    subtitle: "Compare manual, recommendation, supervised, and constrained autonomy",
    difficulty: "Advanced",
    estimatedMinutes: 12,
    shortDescription:
      "Run the same mission event sequence under monitoring-only, recommendation-only, supervised autonomy, and constrained autonomy. Compare completion, response time, pending approvals, and human intervention.",
    learningObjectives: [
      "Understand the four autonomy levels and their approval boundaries.",
      "Explore human oversight and decision speed tradeoffs.",
      "Compare policy outcomes under identical initial conditions and events.",
      "Understand why autonomous systems need constraints and restricted actions.",
    ],
    instructions: [
      "Open the Autonomy Laboratory and run the autonomy strategy comparison.",
      "Read all four runs: manual monitoring, recommendation-only, supervised, and constrained.",
      "Inspect a pending approval or a high-impact action in Decision Analysis.",
      "Change an agent's autonomy level or approval rule, then run the comparison again.",
      "Inspect the decision history and audit log to see recorded human interventions.",
    ],
    setupAction: "Prepare the strategy comparison and approval workflow",
    completionCriteria: [
      "An autonomy strategy comparison with at least three levels was run.",
      "An agent autonomy level was changed or an approval rule was configured.",
      "A decision was inspected in Decision Analysis.",
      "At least one approval was resolved or override recorded.",
    ],
    explanation:
      "Higher autonomy can reduce response time, but it moves execution away from direct human approval. Level 1 can only report. Level 2 needs approval for every operational action. Level 3 automates low and moderate actions and escalates high impact. Level 4 automates high impact within constraints, while restricted actions still require approval and unsupported restricted actions never execute.",
  },
];

export function getAutonomyExperiment(id: AgentExperimentId): AutonomyExperimentDefinition {
  const found = AUTONOMY_EXPERIMENTS.find((experiment) => experiment.id === id);
  if (found === undefined) throw new RangeError(`Unknown autonomy experiment: ${id}.`);
  return found;
}

export function createEmptyAutonomyActivity(): AutonomyActivity {
  return {
    createdAgents: 0,
    configuredAgents: 0,
    createdTasks: 0,
    decisionsInspected: 0,
    approvalsResolved: 0,
    overridesPerformed: 0,
    policyComparisonRuns: 0,
    autonomyStrategyRuns: 0,
    disruptionsObserved: 0,
    autonomyLevelChanged: false,
    simulationStarted: false,
    tutorialCompletedSteps: [],
    lastAction: null,
  };
}

export interface AutonomyExperimentContext {
  activity: AutonomyActivity;
  snapshot: AgentRuntimeSnapshot;
  policyComparison: PolicyComparisonResult | null;
  strategyComparison: PolicyComparisonResult | null;
  operationsActive: boolean;
  demandSurgeApplied: boolean;
}

function criterion(id: string, label: string, detail: string, complete: boolean): AutonomyExperimentCriterion {
  return { id, label, detail, complete };
}

export function evaluateAutonomyExperiment(
  experimentId: AgentExperimentId,
  context: AutonomyExperimentContext,
): AutonomyExperimentProgress {
  const { activity, snapshot, policyComparison, strategyComparison, operationsActive, demandSurgeApplied } = context;
  let criteria: AutonomyExperimentCriterion[];
  if (experimentId === "aut-autonomous-constellation") {
    const satelliteAgents = snapshot.agents.filter((agent) => agent.type === "satellite-operations").length;
    const stationAgents = snapshot.agents.filter((agent) => agent.type === "ground-station-operations").length;
    criteria = [
      criterion(
        "agents-created",
        "Create or configure agents",
        "At least one agent is created or configured for the active simulation.",
        activity.createdAgents > 0 || activity.configuredAgents > 0,
      ),
      criterion(
        "agent-types",
        "Cover satellite and ground roles",
        "The runtime contains at least two agent types and includes satellite and ground-station agents when those assets exist.",
        snapshot.agents.length >= 2 && (satelliteAgents > 0 || snapshot.agents.some((agent) => agent.type !== "satellite-operations")) && (stationAgents > 0 || snapshot.agents.some((agent) => agent.type !== "ground-station-operations")),
      ),
      criterion(
        "tasks-created",
        "Mission tasks exist",
        "At least one mission task is present.",
        snapshot.tasks.length > 0 || activity.createdTasks > 0,
      ),
      criterion(
        "message-delivered",
        "Coordination message delivered",
        "At least one agent message is delivered through the modeled network.",
        snapshot.messages.some((message) => message.deliveryStatus === "delivered"),
      ),
      criterion(
        "decision-inspected",
        "Inspect a decision",
        "At least one agent decision is recorded and inspected in Decision Analysis.",
        snapshot.decisions.length > 0 && activity.decisionsInspected > 0,
      ),
    ];
  } else if (experimentId === "aut-network-under-disruption") {
    criteria = [
      criterion(
        "disruption-observed",
        "Disruption observed",
        "The simulation contains a failure or active disruption observed by the runtime.",
        activity.disruptionsObserved > 0,
      ),
      criterion(
        "decisions-recorded",
        "Agents respond",
        "At least one agent decision is recorded while the runtime has observed infrastructure.",
        snapshot.decisions.length > 0,
      ),
      criterion(
        "communication-attempted",
        "Coordination message exists",
        "At least one message is delivered or fails because of communication conditions.",
        snapshot.messages.some((message) => message.deliveryStatus === "delivered" || message.deliveryStatus === "failed"),
      ),
      criterion(
        "task-progress",
        "Task or recovery inspected",
        "A task completed or failed, or a recovery action was recorded and inspected.",
        snapshot.tasks.some((task) => task.status === "completed" || task.status === "failed") ||
          (snapshot.decisions.some((decision) => decision.selectedAction !== null && ["recover-satellite", "recover-ground-station", "recover-link"].includes(decision.selectedAction.actionType)) && activity.decisionsInspected > 0),
      ),
      criterion(
        "human-oversight",
        "Human approval or override recorded",
        "At least one approval is resolved or an override is recorded.",
        activity.approvalsResolved > 0 || activity.overridesPerformed > 0,
      ),
    ];
  } else if (experimentId === "aut-bandwidth-allocation") {
    criteria = [
      criterion(
        "allocation-context",
        "Operations or demand surge prepared",
        "The operations layer is active or a demand surge was applied.",
        operationsActive || demandSurgeApplied,
      ),
      criterion(
        "policy-comparison",
        "Policy comparison run",
        "At least one policy comparison with two or more policies was run.",
        activity.policyComparisonRuns > 0 && policyComparison !== null && policyComparison.runs.length >= 2,
      ),
      criterion(
        "agent-decision",
        "Ground or network decision recorded",
        "At least one ground-station or network coordination decision is recorded.",
        snapshot.decisions.some((decision) => {
          const agent = snapshot.agents.find((entry) => entry.id === decision.agentId);
          return agent !== undefined && (agent.type === "ground-station-operations" || agent.type === "network-coordination");
        }),
      ),
      criterion(
        "resource-message",
        "Resource message exists",
        "At least one resource request or resource allocation message exists.",
        snapshot.messages.some((message) => message.type === "RESOURCE_REQUEST" || message.type === "RESOURCE_ALLOCATION"),
      ),
    ];
  } else {
    criteria = [
      criterion(
        "strategy-comparison",
        "Strategy comparison run",
        "An autonomy strategy comparison with at least three control levels was run.",
        activity.autonomyStrategyRuns > 0 && strategyComparison !== null && strategyComparison.runs.length >= 3,
      ),
      criterion(
        "autonomy-configured",
        "Autonomy or approval rule configured",
        "An agent autonomy level was changed or an approval requirement was configured.",
        activity.autonomyLevelChanged || snapshot.auditLog.some((entry) => entry.kind === "set-approval-rule"),
      ),
      criterion(
        "decision-inspected",
        "Decision inspected",
        "A decision was inspected in Decision Analysis.",
        activity.decisionsInspected > 0,
      ),
      criterion(
        "human-oversight",
        "Approval or override recorded",
        "At least one approval was resolved or an override was recorded.",
        activity.approvalsResolved > 0 || activity.overridesPerformed > 0,
      ),
    ];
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

export function evaluateAutonomyTutorial(args: {
  activity: AutonomyActivity;
  snapshot: AgentRuntimeSnapshot;
}): { steps: AutonomyTutorialStep[]; completed: boolean; completedCount: number } {
  const { activity, snapshot } = args;
  const steps: AutonomyTutorialStep[] = [
    {
      id: "create-agent",
      label: "Create an autonomous agent",
      description: "Use the Autonomy Laboratory to create an agent and assign infrastructure.",
      complete: activity.createdAgents > 0 || snapshot.agents.length > 0,
    },
    {
      id: "assign-infrastructure",
      label: "Assign infrastructure",
      description: "Assign a satellite, ground station, or network role to an agent.",
      complete: activity.configuredAgents > 0 || snapshot.agents.some((agent) => agent.assignment.id !== null),
    },
    {
      id: "define-objective",
      label: "Define an objective",
      description: "Configure an objective or policy for an agent.",
      complete: activity.configuredAgents > 0 || snapshot.agents.some((agent) => agent.policy.adaptationEnabled),
    },
    {
      id: "select-autonomy",
      label: "Select an autonomy level",
      description: "Choose from Level 1 Monitoring Only to Level 4 Constrained Autonomy.",
      complete: activity.autonomyLevelChanged,
    },
    {
      id: "start-simulation",
      label: "Start the simulation",
      description: "Start the active simulation and let at least one agent cycle run.",
      complete: activity.simulationStarted && snapshot.lastCycleAtSimSeconds !== null,
    },
    {
      id: "inspect-decision",
      label: "Inspect an agent decision",
      description: "Open Decision Analysis and inspect the observations, candidates, and explanation.",
      complete: activity.decisionsInspected > 0,
    },
    {
      id: "resolve-approval",
      label: "Approve or reject a proposed action",
      description: "Resolve a pending action in the approval center.",
      complete: activity.approvalsResolved > 0,
    },
    {
      id: "evaluate-outcome",
      label: "Evaluate the outcome",
      description: "Inspect the measured result of an executed, failed, or rejected decision.",
      complete: snapshot.decisions.some((decision) => decision.status === "executed" || decision.status === "failed" || decision.status === "rejected") && activity.decisionsInspected > 0,
    },
  ];
  const completedCount = steps.filter((step) => step.complete).length;
  return { steps, completed: completedCount === steps.length, completedCount };
}

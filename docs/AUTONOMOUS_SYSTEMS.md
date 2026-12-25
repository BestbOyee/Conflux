# Autonomous Space Systems — Phase 14 Reference

This document describes the CONFLUX multi-agent simulation system: six agent
types, a deterministic decision engine, modeled communication, task scheduling,
conflict resolution, centralized authorization, bounded policy adaptation,
evaluation, experiments, and integrations. It also states clearly what is
deterministic rules, what is a utility calculation, and what is a simplified
educational model.

> **Scope statement:** CONFLUX agents are simulated decision entities inside the
> existing space infrastructure simulation. They do not represent real spacecraft
> autonomy, certified collision avoidance, operational conjunction assessment,
> or machine learning. All actions use existing simulation events, allocation
> controls, and infrastructure state.

## 1. Architecture and boundaries

Pure agent logic lives under `lib/agents/**` with shared contracts in
`types/agents.ts`. Core modules never import React, Next.js, Zustand, or Three.js.
The UI and `store/autonomyStore.ts` only submit commands and display snapshots.

| Path | Responsibility |
| --- | --- |
| `lib/agents/core/AgentCatalog.ts` | Agent types, fixed capabilities, default objectives, default agents, deterministic factories |
| `lib/agents/core/AgentLifecycle.ts` | Validated lifecycle state transitions |
| `lib/agents/core/AgentRuntime.ts` | Deterministic tick, decision cycle orchestration, execution through `AgentCommandPort`, approvals, audit, adaptation, metrics |
| `lib/agents/observation/ObservationService.ts` | Builds `AgentObservation` from the real `SimulationState`; optional sustainability observation |
| `lib/agents/observation/StateEstimator.ts` | Per-agent state estimate, problem detection, relevant observations and summaries |
| `lib/agents/decisions/CandidateAction.ts` | Context-driven candidate generation and capability/constraint validation |
| `lib/agents/decisions/DecisionEngine.ts` | Candidate scoring, policy selection, centralized authorization classification, transparent decision records |
| `lib/agents/decisions/UtilityPolicy.ts` | Utility formula, risk penalty, cooperative bonus, calculation explanation |
| `lib/agents/decisions/RuleBasedPolicy.ts`, `PriorityPolicy.ts`, `CooperativePolicy.ts` | Deterministic alternative selection policies |
| `lib/agents/communication/AgentMessage.ts`, `MessageRouter.ts` | Typed messages, BFS path search over active modeled links, capacity reservation, hop delay, duplicate rejection, delivery revalidation |
| `lib/agents/tasks/TaskManager.ts`, `TaskScheduler.ts`, `TaskDependencies.ts`, `DefaultTasks.ts` | Task model, valid task transitions, dependency cycles/blockers, capability and reachability assignment |
| `lib/agents/coordination/ConflictResolver.ts`, `CoordinationManager.ts`, `SharedObjectives.ts` | Deterministic arbitration and exclusive target reservations, message effects, shared-need scoring |
| `lib/agents/authorization/ActionAuthorization.ts`, `ApprovalManager.ts` | Action risk metadata, autonomy-level rules, centralized approval decisions |
| `lib/agents/policies/PolicyConfiguration.ts`, `PolicyAdaptation.ts` | Policy presets, validation, bounded measurable adaptation and reset |
| `lib/agents/evaluation/AgentMetrics.ts`, `PolicyComparison.ts`, `DesignAutonomy.ts` | Runtime metrics, isolated identical-condition comparisons, design autonomy comparison |
| `lib/agents/experiments/autonomyExperiments.ts` | Four guided experiments and eight-step tutorial progress from real activity/state |
| `store/autonomyStore.ts` | Active-simulation, isolated Digital Twin, and isolated comparison orchestration |
| `components/autonomy/**` | Five workspace areas, inspector, decision timeline, coordination graph, laboratory, tutorial |
| `components/space/AgentOverlayLayer.tsx` | Actual agent rings, coordination/message links, alert labels on the existing 3D Earth |

### Runtime integration

- The active workspace uses the existing simulation, operations, sustainability,
  and real-world stores. Operational actions are executed only through
  `AgentCommandPort`, which dispatches typed events to the existing engine or
  calls existing operations controls.
- Policy/strategy comparisons and design comparisons construct fresh isolated
  `SpaceSimulationEngine` instances. They never mutate the active simulation,
  catalog records, or saved designs.
- Digital Twin experiments use the existing isolated twin snapshot and clock.
- Choices of agent logic do not live in React components.

## 2. Agent types and capabilities

Capabilities are fixed per agent type and enforced before a candidate action is
considered feasible.

| Agent type | Assigned infrastructure | Capabilities | Primary responsibilities |
| --- | --- | --- | --- |
| Satellite Operations | One satellite | `monitor-power`, `monitor-capacity`, `monitor-status`, `request-maintenance`, `recommend-adjustment`, `coordinate-recovery` | Monitor actual power, capacity, and status; detect degraded or offline conditions; request maintenance/recovery; never invent inaccessible telemetry |
| Ground Station Operations | One ground station | `monitor-station`, `track-connections`, `detect-overload`, `prioritize-demand`, `allocate-resources`, `request-maintenance`, `coordinate-recovery` | Monitor availability, demand, connected satellites, overload; coordinate demand reductions or resource requests |
| Network Coordination | Network-wide virtual role | `monitor-network`, `reroute-traffic`, `allocate-resources`, `coordinate-recovery`, `recommend-adjustment` | Monitor connectivity, disconnected assets, bottlenecks; coordinate allocation policies and recovery |
| Mission Management | Mission-wide virtual role | `manage-missions`, `assign-tasks`, `coordinate-recovery`, `recommend-adjustment` | Track missions/tasks, assign work, detect objective violations, coordinate supporting agents |
| Sustainability Monitoring | Sustainability virtual role | `monitor-sustainability`, `recommend-adjustment`, `report-status` | Inspect actual orbital density and available screening summaries; flag concerns; recommend hypothetical design adjustments; never claim operational collision authority |
| Infrastructure Recovery | Recovery virtual role | `recover-infrastructure`, `request-maintenance`, `monitor-status`, `coordinate-recovery` | Identify modeled failures, evaluate supported recovery options, coordinate restoration, prioritize critical services |

## 3. Agent lifecycle

Supported states: `idle`, `observing`, `evaluating`, `executing`, `coordinating`,
`waiting`, `awaiting-approval`, `blocked`, `degraded`, `failed`, `recovering`.
Transitions are checked by `canTransitionAgentState` and thrown as `RangeError`
when invalid. Valid transitions include observation/evaluation from active
states, execution only from selected/approved contexts, coordination/waiting
states, degraded/failed escalation for infrastructure conditions, and recovery
back to observing/idle. Same-state transitions are valid. Invalid source states
return false instead of crashing.

## 4. Observation and state estimation

`observeSimulation` reads the actual `SimulationState`:

- Satellites: id, name, operational status, power fraction and stored Wh,
  capacity Mbps.
- Ground stations: status, active link ids, connected satellite count, capacity,
  allocated/offered/unserved demand, overloaded link count.
- Links: active/inactive/failed status, endpoints, capacity, utilization,
  offered/allocated/unserved demand, remaining capacity, modeled latency.
- Network metrics, failed link ids, recent event ids, operations-active flag,
  task/message context, and optional sustainability indicators derived from
  actual density/screening data.

The state estimator produces per-agent estimates and identifies problems only
from observed fields. It does not fabricate missing telemetry, covariance, or
sensor values.

## 5. Deterministic decision cycle

The runtime runs at a configurable simulated-time interval, default 5 s, not on
every render:

1. Receive simulation state and optional sustainability observation.
2. Collect observations and update per-agent state estimates.
3. Refresh task states and detect operational problems.
4. Generate valid candidate actions from agent type, assignment, observations,
   tasks, and constraints.
5. Validate capabilities, resource budget, recovery/demand constraints, target
   existence, operations-layer availability, and action metadata.
6. Score and select under the configured policy.
7. Assign centralized authorization and create approval records when needed.
8. Resolve conflicts deterministically and reserve exclusive targets.
9. Obtain delivery paths and queue messages where required.
10. Execute approved actions through `AgentCommandPort`.
11. Measure post-action simulation state and record actual results.
12. Append decision history, lifecycle updates, audit entries, and metrics.

Every decision record contains agent identity, simulation timestamp, trigger,
observation summary and used observations, all candidates with scores and
feasibility, selected action, selection method and reason, constraints
considered, expected result, actual result, authorization, execution event id,
conflict resolution, and human resolution metadata.

### Policy types

- **Rule-Based:** follows the configured deterministic rule order. For example,
  if power falls below the threshold, prefer recovery/maintenance actions before
  reporting.
- **Priority-Based:** ranks feasible candidates by action metadata priority and
  configured action priority order. Emergency/high-priority messages outrank
  general reporting.
- **Utility-Based:** maximizes the normalized weighted utility score.
- **Cooperative:** uses utility scoring plus a bounded cooperative bonus and
  shared-need boost learned from delivered coordination messages.

### Utility formula

The published utility formula is:

**U = w₁P + w₂R + w₃C − w₄K**

where P is normalized mission performance, R is normalized resilience
contribution, C is normalized communication service, K is normalized resource
cost, and w₁ through w₄ are configurable nonnegative weights. Component scores
are normalized from 0 to 1; resource cost is subtracted. Candidate selection
uses:

**selection score = U + cooperative bonus − risk penalty**

where risk penalty = 1 − risk tolerance × risk weight with risk weights 0 for
low, 0.02 for moderate, 0.08 for high, and 0.2 for restricted. The utility value
and selection score are reported separately with actual arithmetic values in the
decision explanation. These are transparent deterministic calculations, not
learned predictions.

## 6. Communication and routing

Messages are typed and include unique id, sender, recipient list, type,
simulation timestamp, priority, payload, required capacity, delivery status,
delivery time, failure reason, and routed node/link ids. Supported types:
`STATUS_UPDATE`, `RESOURCE_REQUEST`, `RESOURCE_ALLOCATION`, `FAILURE_ALERT`,
`MAINTENANCE_REQUEST`, `MISSION_ASSIGNMENT`, `ROUTE_REQUEST`, `ROUTE_UPDATE`,
`RECOVERY_REQUEST`, `TASK_COMPLETED`, and `COORDINATION_PROPOSAL`.

Routing rules:

- Agents anchor to their assigned satellite or ground-station node. Global
  agents anchor to a virtual control node linked only to **operational** ground
  stations, so global coordination fails if no station is operational.
- Path search is deterministic breadth-first search over active, non-failed
  modeled links. Link capacity and reserved capacity are checked per message.
- Required capacity is reserved on every link of the path. Each hop adds the
  modeled message hop delay plus link propagation latency; delivery time is in
  simulation seconds.
- Duplicate message ids are ignored rather than processed twice.
- At delivery time the route is revalidated against the current observation. If
  a link or station disappeared, the message fails and reserved capacity is
  released.
- Disconnected/offline recipients do not receive unavailable messages.

## 7. Task scheduling and dependencies

Tasks include id, name, description, assigned agent, required capabilities,
priority, start conditions/time, completion conditions, resource requirement,
deadline, dependencies, status, and execution result. Task states are `pending`,
`available`, `assigned`, `in-progress`, `blocked`, `completed`, `failed`, and
`cancelled`; transitions are validated and invalid transitions throw.

The mission management agent proposes assignments only when:

- the task is available and unassigned;
- its dependencies are completed;
- the candidate agent is not paused, failed, or degraded, has no current task,
  and possesses every required capability;
- a modeled communication path exists from the mission agent to the candidate.

Workload and type affinity break ties deterministically. Multiple dependencies
and self-dependency/cycle validation prevent impossible assignments. Completion
conditions are evaluated from actual observations and task/agent state, not from
elapsed animation.

Default mission tasks cover network monitoring, satellite power verification,
demand service, sustainability review, and asset recovery; recovery depends on
network monitoring.

## 8. Coordination and conflict resolution

Each cycle collects proposed operational actions and resolves conflicts
centrally before execution:

1. Sort by action priority descending.
2. Sort by risk severity descending: restricted, high, moderate, low.
3. Sort by agent id, then target key, then decision id.

Non-low-risk actions reserve their exclusive target key for the cycle. A later
agent proposing a conflicting action on the same target is deferred with a
reason and can retry in a later cycle. Low-risk reporting actions do not require
exclusive target reservation. Reservations clear every cycle, so no resource is
over-allocated across simultaneous agents. Delivered messages update agent
coordination state and shared objective needs; communication failures are
recorded and reduce coordination credit.

## 9. Autonomy levels, authorization, and human oversight

Autonomy is deliberately bounded. Restricted actions always require approval
and unsupported restricted actions never execute.

| Level | Name | Behavior |
| --- | --- | --- |
| 1 | Monitoring Only | Low-risk reporting/flagging may occur; operational actions cannot execute even if requested |
| 2 | Recommendation | Low-risk reporting is automatic; moderate, high, and restricted actions require explicit human approval |
| 3 | Supervised Autonomy | Low and moderate actions may execute automatically; high actions require approval unless the user explicitly changes the rule; restricted always requires approval |
| 4 | Constrained Autonomy | Low, moderate, and high actions may execute within agent constraints unless configured otherwise; restricted always requires approval and unsupported restricted actions never execute |

Action risk classes include low reports/flags, moderate demand/resource changes,
high task reassignment/deactivation/recovery, and restricted orbit maneuvers or
critical configuration changes. All authorization decisions are centralized in
`ActionAuthorization.ts` and `DecisionEngine.ts`, not in UI components.

Human controls: pause all, pause/resume one agent, disable/resume autonomy,
approve/reject pending actions, override a decision to hold it, configure
approval requirements, reset adaptation, and inspect the audit log. Rejected,
overridden, paused, and autonomy-disabled decisions do not execute. Every human
intervention is recorded with simulation time, agent, decision id, and note.

## 10. Disruption response and cascading behavior

Agents observe modeled events and state changes only: satellite failure or
disable, ground-station outage, link failure, power depletion, overload,
demand surge, space-weather effects, congestion warnings, and scheduled
maintenance. Response workflow: simulation records event; agents observe
updated state; agents estimate consequences; candidates are generated;
coordination messages are routed; authorization is checked; approved actions
execute through existing events/controls; network and infrastructure metrics are
recomputed; the outcome is recorded.

Supported responses include reassigning tasks, reducing lower-priority demand,
rerouting or allocation policy changes, requesting maintenance/recovery,
restoring modeled services where supported, and activating available
infrastructure through existing controls. Agents do not repair physical failures
the simulation does not model as repairable. Cascading conditions emerge from
actual changed state: for example, one satellite becoming offline can increase
load or unserved demand elsewhere and trigger later capacity observations.

## 11. Policy adaptation — bounded, deterministic, reversible

Optional adaptation is a documented rule, **not machine learning**. After
recorded outcomes, the agent moves configured weights and risk tolerance by a
small bounded step:

- failure increases resilience/communication emphasis up to configured caps;
- success can reduce cost sensitivity modestly;
- communication failure increases communication emphasis;
- all weights stay within 0 to 2, risk tolerance within 0 to 1, and weights are
  normalized for utility use;
- adaptation never changes capabilities, allowed actions, autonomy level,
  approval rules, or safety constraints;
- every change is logged with reason, and reset returns to the configured
  baseline weights.

## 12. Comparison, metrics, and experiments

Isolated comparisons use the same scenario, initial simulation state, demand
baseline, and deterministic event sequence for every configuration (for example
resource-efficiency, mission-continuity, resilience-first, cooperative-balanced
policies, or autonomy Levels 1–4). Metrics come from actual runtime records:
mission completion rate, tasks completed/failed, response time, recovery time,
actions executed/rejected, resource consumption, coordination overhead,
messages delivered, communication failures, unauthorized action attempts,
human interventions, policy decisions, and runtime duration. Pending approvals
stay pending in comparisons because no human is present.

Design autonomy comparison builds a fresh isolated scenario from an engineering
draft and compares monitoring-only vs configured autonomous coordination without
modifying the draft. Digital Twin experiments keep assumptions separate from
sourced real records.

Four guided experiments use actual agent state:

- **A — The Autonomous Constellation:** create/configure satellite and station
  agents, observe decentralized coordination and shared objectives.
- **B — The Network Under Disruption:** infrastructure disruption, detection,
  communication, and coordinated recovery; no cyberattack instructions.
- **C — Who Gets the Bandwidth?:** demand exceeds capacity; compare priority,
  utility, and cooperative allocation policies.
- **D — Human Versus Autonomous Mission Control:** manual, recommendation-only,
  supervised, and constrained control under identical conditions.

The eight-step tutorial completes only from actual interactions: create agent,
assign infrastructure, define objective, select autonomy level, start
simulation, inspect decision, approve/reject proposed action, evaluate outcome.

## 13. Integrations

- **Simulation:** 3D agent rings/message lines, selected-agent inspector,
  overview metrics from actual runtime state, ticker driving simulation-time
  cycles.
- **Operations Control:** new Autonomy tab; approval-gated demand changes,
  allocation policy changes, maintenance requests, and recovery actions map to
  operations controls/events; manual controls remain.
- **Analytics:** new Autonomy tab with comparisons and metrics.
- **Design Lab:** new Autonomy subtab configuring per-design autonomy and
  comparing monitoring vs coordination in an isolated scenario.
- **Digital Twin:** isolated agent runtime initialized from twin state; sourced
  catalog records are never modified.
- **Space Sustainability:** sustainability agent reads actual orbital density
  and screening summaries; labels are educational warnings, not certified
  collision avoidance.
- **Infrastructure Intelligence:** agents consume supported warnings; analytical
  findings and agent decisions remain distinct.
- **Academy:** explanations for autonomous systems, multi-agent systems,
  distributed decision-making, coordination protocols, decision policies, human
  oversight, autonomy levels, fault tolerance, resource allocation, and bounded
  policy adaptation.

## 14. Performance considerations

- Decision cycles run on simulated-time intervals, not render frames.
- The active store only publishes new snapshots when relevant state changes.
- Message routing is bounded breadth-first search over current active links;
  default agent count is one per satellite/station plus global roles.
- Conflict resolution and candidate evaluation sort small deterministic lists.
- Policy and strategy comparisons run in isolated engines and are triggered by
  explicit user actions, not continuously.
- 3D overlay uses existing scene markers and lightweight lines; no per-frame
  React state updates.

## 15. Known limitations

- Agents are educational deterministic simulations, not real autonomous
  spacecraft or certified operational decision systems.
- No generative AI and no neural network/machine-learning training are used;
  policy adaptation is a bounded deterministic rule.
- Public orbital data lacks covariance and operational status; sustainability
  observations are simplified density/screening indicators only.
- Communication routing reserves capacity at message level; it does not model
  RF link budgets, packet queues, retransmission protocols, or full network flow.
- Actions only cover infrastructure supported by the existing simulation:
  demand changes, allocation policy, link/satellite/station disable and enabled
  recovery where supported, task reassignment, reports, and recommendations.
  Physical repair, orbit maneuvers, and critical configuration changes are
  restricted/unsupported for automatic execution.
- Policy comparisons isolate active simulation but use a short documented
  deterministic event sequence and default demand baseline; they are not
  exhaustive optimizations.
- Live CelesTrak network retrieval and browser visual review were not verified
  in the development environment where this phase was built; automated checks
  use injected/local data.
- No save format migration is needed because agent workspace state is
  session/in-memory; existing saved designs and scenarios are preserved and never
  rewritten by agent comparison or initialization.

## 16. Classification of models

| Area | Classification |
| --- | --- |
| Lifecycle transitions, candidate validation, authorization rules, routing, task dependencies, conflict sorting, adaptation bounds | Deterministic rules |
| Utility score, risk penalty, cooperative bonus, shared-need boost, policy comparison metrics | Deterministic arithmetic / transparent utility calculation |
| Observation summaries, message coordination, demand changes, recovery controls | Integration with existing modeled simulation state/events |
| Agent abilities and heuristic candidate scores, policy presets, default demand baseline, experiment criteria | Simplified educational models with documented assumptions |

## 17. Commands and verification

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run dev
```

Open `/autonomy`. See the main README for all workspace routes and commands.

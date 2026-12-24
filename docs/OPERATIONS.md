# Operations Control (Phase 11)

Operations Control is the workspace at `/operations` where an infrastructure
network is operated over simulated time. It reuses the existing simulation
engine, simulation clock and orchestrator, orbital propagation, visibility and
network graph, failure validation, scenario registry, 3D viewport, design
laboratory, experiment catalog, Academy and storage adapters. It does not run a
second simulation or duplicate physics, graph or failure logic.

The operations layer is optional state on `SimulationState.operations`. When it
is active, the existing `SpaceSimulationEngine` executes scheduled operations
events, recomputes the real network with the operations allocation model, and
records telemetry. Scenarios without an operations setup are unchanged.

## Workspace layout

`/operations` uses the shared application shell and `SimulationViewport` as the
dominant 3D view, a six-metric overview row (operational satellites, active
ground stations, active links, network availability, communication demand
served, power reserve) and a contextual operations panel with eight tabs:

| Tab | Purpose |
| --- | --- |
| Missions | Create/evaluate missions from five templates, inspect conditions and debriefs |
| Schedule & Timeline | Create, inspect and cancel scheduled operational events; view chronological execution history |
| Assets | Inspect satellites/stations and open scheduling or maintenance for an asset |
| Maintenance | Preview station/satellite maintenance, dependencies, alternatives, isolated tested outcome and schedule it |
| Communication Resources | Allocation policy, per-node/per-class demand, served/unserved totals, overloaded links and budget categories |
| Decision Support | Deterministic warnings, recommendations, isolated intervention tests and explicit apply |
| Operational Analytics | Availability, demand vs capacity, power, mission performance, utilization, unserved demand, maintenance impact and recovery from recorded telemetry |
| Operations Challenges | Four guided challenges with objectives, conditions, constraints, hints, live criteria and post-challenge debriefs |

A short six-step guided tutorial (`operations-control`) is available in the
workspace header and from CONFLUX Academy. Step completion comes from real
selections, accepted store actions, clock advancement and mission evaluation,
not from a Continue click.

## Simulation-time model and scheduler

Time is the existing `SimulationClock` simulated time. Events are scheduled at
absolute simulated seconds. `SimulationOrchestrator` advances the clock in the
configured fixed step; the engine dispatches due operations events inside the
step.

- **Chronological execution:** due events execute in ascending
  `scheduledAtSimSeconds`, then ascending event id. Same-time events therefore
  have a deterministic order. Generated completion events execute in the same
  ordering model after their start event.
- **No duplicate execution:** each scheduled event has a status
  (`scheduled`, `completed`, `failed`, `cancelled`). Only `scheduled` events are
  selected; execution marks the event before/with applying its effect.
- **Immediate events:** an event scheduled at the current simulated time runs
  during dispatch. Future events wait for the step that reaches their scheduled
  time.
- **Pause, acceleration and reset:** pausing the shared clock pauses event
  execution because no simulated time passes. Speed changes only change how
  simulated time advances; execution order depends on simulated time, not real
  frame time. Reset restores the scenario's initial state (including initial
  scenario events and telemetry), so a fresh run can execute the same sequence
  again. Resetting during a local run does not delete saved designs,
  experiments or challenges.
- **Live validation and failure:** each event is validated structurally when
  scheduled and revalidated against live state when it executes. A rejected
  execution is recorded as `failed` with a reason; it does not mutate the
  target. A failed event cannot execute twice.
- **Operational completion:** when simulated time reaches the run duration the
  engine marks the operations run completed, cancels events that have not
  executed, and asks the orchestrator to auto-pause the clock. Unfinished
  maintenance windows are cancelled and do not count as completed. The UI shows
  the end-of-period banner; analytics, missions and challenges evaluate against
  the recorded window.

### Operational event types

| Type | Effect |
| --- | --- |
| `satellite-activation` / `satellite-deactivation` | Restore an offline/degraded satellite or take an operational satellite offline |
| `ground-station-outage` / `ground-station-restoration` | Take a station offline or restore it |
| `satellite-maintenance` / `ground-station-maintenance` | Start a timed maintenance window (asset offline) and generate a completion event |
| `satellite-capacity-change` / `ground-station-capacity-change` | Set a new finite node capacity in Mbps |
| `demand-change` | Set a demand profile value for a node and priority class |
| `power-depletion` | Deplete a satellite battery to trigger the existing power failure path |
| `satellite-repositioning` | Simplified maneuver: satellite offline for a duration, target circular orbit applied at completion |
| `infrastructure-upgrade` | Increase node capacity by a configured delta |
| `space-weather` | Start a deterministic environmental power/capacity stress window |
| Completion events | `satellite-maintenance-completion`, `ground-station-maintenance-completion`, `satellite-repositioning-completion` are scheduler-generated only and require the matching source event |

Scenario-provided events have `source: "scenario"` and cannot be cancelled by
the operator. User events can be cancelled only while still scheduled.

### Simplifications

- Repositioning is not orbital mechanics or a delta-v calculation. It takes the
  satellite offline for a fixed duration, deducts a fixed battery cost at start
  and a fixed budget cost, and applies the target circular orbit at completion.
  There is no transfer trajectory, plane-change energy or intermediate orbit.
- Maintenance is a timed offline window with concurrency and budget checks. It
  does not model spare parts, repair probability, crew scheduling or condition
  degradation.
- Power depletion uses the existing simplified satellite power model. Offline
  satellites in the mission scenarios neither drain nor generate power, so
  deactivation can preserve a battery reserve; there is no eclipse or recharge
  model.
- Space weather uses the existing deterministic environmental effect helpers on
  the current state; it is not a solar-weather forecast.

## Communication demand and priority allocation

Demand profiles are stored on nodes (`demandByNodeKeyByPriority`) for five
priorities in strict order:

`emergency > critical-infrastructure > navigation-timing > scientific > general`

Missing classes are zero. A link offers the maximum profile value of its
endpoints for each class, so the offered demand is not double-counted across a
node's incident links in the metrics. Allocation runs inside the existing
`computeNetwork` pass as an optional operations allocation step; link creation,
visibility, capacity limits and failure rules are unchanged.

Policies:

- **priority** (default): strict global class order. Every active link serves
  emergency first across the network, then critical infrastructure, and so on.
  Lower classes get only remaining endpoint capacity.
- **proportional**: each link splits available capacity among classes in
  proportion to offered demand on that link.
- **throughput**: fills links in deterministic link-id order; within each link
  higher-priority classes are served first. Because endpoints share capacity,
  an earlier link can consume capacity that a later link's high-priority traffic
  would use under strict priority.

Each link reports offered, allocated and unserved Mbps, utilization,
overloaded status and per-class results. Network metrics expose total allocated
demand, unserved demand, offered demand and overloaded link count. A node with
demand but no active link counts its demand as unserved; this is why the
Decision Support tab can report disconnected demand immediately after loading a
scenario. Allocation has no queues, latency guarantees, packets or routing: it
is a deterministic capacity split.

When an operations run starts on a scenario with no explicit initial demand and
no operations demand profiles, the store seeds a documented 300 Mbps general
profile on each ground station so the sandbox has measurable demand. Scenarios
with explicit demand (including the challenges) keep their defined profiles.

## Operational resource budget

The resource model is deliberately transparent and measured in illustrative
relative units, not currency. `buildOperationalResourceSummary` reports six
categories with units and assumptions:

| Category | Unit | Meaning |
| --- | --- | --- |
| Power | Wh / fraction | Satellite battery energy and lowest battery reserve |
| Capacity | Mbps | Offered, allocated and unserved network capacity |
| Satellites | count | Operational, offline, maintenance and repositioning satellites |
| Station availability | count / fraction | Operational ground stations and availability |
| Budget | illustrative units | Spent and remaining operational budget |
| Maintenance capacity | slots | Active and maximum concurrent maintenance windows |

Cost rules (`lib/operations/core/OperationsConfig.ts`, summary 2,000 units,
default duration 24 h, telemetry every 300 s, max concurrent maintenance 2):

- Maintenance: 20 units per started hour, minimum 1 unit.
- Infrastructure upgrade: 0.5 units per Mbps added, minimum 1 unit.
- Satellite repositioning: 60 units (plus the simplified battery cost).
- Mission and intervention effects use only the existing engine and budget
  ledger; insufficient budget fails an event rather than silently clamping it.

## Mission planning and evaluation

Five templates create pre-filled missions whose conditions can be edited:

1. Global Communications Support
2. Emergency Response Network
3. Scientific Observation Campaign
4. Critical Infrastructure Continuity
5. Resource-Constrained Operations

A mission has objectives, target region, required communication capacity,
required operational satellites/stations, priority, start time, duration,
resource budget, assigned satellites, success conditions and failure
conditions. Conditions are typed metric comparisons using only real
`SimulationState` data: coverage, demand served, mission uptime, network and
infrastructure availability, minimum satellite power, average unserved demand,
resource usage, failed scheduled events, operational satellite count and
operational ground-station count.

`evaluateMission` uses telemetry samples recorded inside the mission window,
plus the live state only when the evaluation time is inside the window.
Telemetry records the same network, power, availability and budget values the
UI displays. A mission is:

- `scheduled` before its window starts (no completion fraction is invented),
- `active` during the window with current condition status,
- `completed` at window end only when every success condition is met and no
  failure condition is triggered,
- `failed` at window end otherwise, listing unmet success and triggered failure
  condition ids.

Finished-window evaluation uses recorded samples, so later overloads do not
rewrite a completed mission result. Evaluating the same state twice produces
identical output. There is no manual "complete mission" control.

## Warnings, recommendations and intervention testing

Warnings are deterministic rules evaluated from the current state and recorded
telemetry. Categories include power reserve, disconnected/unserved demand,
capacity bottlenecks, maintenance redundancy/budget and mission risk. Each
warning carries severity, title, explanation, cause, consequences, affected
node keys, supporting data, recommendation ids and suggested interventions.
Warnings never change simulation state.

Recommendations map warnings to concrete typed interventions (for example,
reduce a priority class's demand on a node, activate an offline satellite,
change allocation policy, schedule a maintenance alternative). Each
recommendation explains its rationale, evidence and expected effect.

The UI distinguishes:

- **Measured** — values from the current live state/telemetry.
- **Tested** — results of `evaluateIntervention`, which runs the intervention
  on an isolated copy of the state and returns before/after metrics with
  `isolated: true`. It never changes the active engine or store.
- **Predicted** — heuristic expectations that are not a simulation result.

Testing is always separate from applying. Applying an intervention requires an
explicit user action in Decision Support (or an explicit zustand action call)
and dispatches real typed simulation events through the same engine; it is
recorded in event history and consumes budget/telemetry like any other event.

## Maintenance planning

`buildMaintenancePreview` shows target dependencies (connected operational
satellites/links), cost, window feasibility, concurrency and budget checks. An
immediate (starts-now) window is tested in an isolated engine copy to show
before/after demand and availability; future windows are explicitly labeled as
not tested because their visibility and state depend on future orbital motion.
Alternatives include rescheduling, using another station where available, and
accepting or mitigating the degradation. Feasibility is rechecked when the
scheduled window executes; if the asset went offline or maintenance slots are
full, the event fails live validation.

## Operational analytics

All analytics series come from recorded telemetry samples and the live
simulated state; there are no synthetic chart values. Panels cover network
availability, demand vs capacity, satellite power reserve, mission performance,
utilization, unserved demand, maintenance impact and recovery. Explanations
state what changed, why, likely causes and contributing components. With fewer
than two samples the charts show the live snapshot and say so.

## Guided challenges

Four challenges are registered as scenarios and evaluate real engine results:

| Challenge | Scenario | Focus | Completion criteria |
| --- | --- | --- | --- |
| The 72-Hour Communications Mission | `ops-scenario-72h-communications` | 72 h, power/weather/outages, global | All five criteria at completion: demand served ≥ 55%, mission uptime ≥ 75%, mean network availability ≥ 15%, minimum power ≥ 8%, failed events ≤ 2 |
| Emergency Network Activation | `ops-scenario-emergency-activation` | 4 h, Africa, offline satellites and priority | Operational satellites ≥ 10, emergency served ≥ 90%, demand served ≥ 35%, coverage ≥ 40%, no failed events, budget spend ≤ 250 units |
| Maintenance Without Blackout | `ops-scenario-maintenance-without-blackout` | 12 h, required station maintenance around outage | Required maintenance completed ≥ 3, total completed ≥ 3, mean availability ≥ 15%, demand served ≥ 28%, no failed events, spend ≤ 500 units |
| Resource Allocation Crisis | `ops-scenario-resource-allocation-crisis` | 8 h, constrained capacity and demand classes | Emergency served ≥ 90%, critical served ≥ 85%, demand served ≥ 17%, utilization ≥ 15%, no failed events, spend ≤ 800 units |

Each definition has an objective, initial conditions, constraints, hints,
completion description and debrief. Criteria are evaluated from actual
telemetry and live state; a challenge is complete only when the run has
finished and every criterion is met. Loading a challenge restores its scenario
baseline and starts an operations run without touching saved designs or
existing experiments. Challenge scenarios are calibrated so the default
behavior does not automatically pass; the operator must make real scheduling,
activation, maintenance or allocation decisions.

## Integration and compatibility

- **Simulation / Infrastructure**: `/operations` uses `SimulationViewport`,
  selection and the same engine/store. Scenario loading and reset keep working.
- **Experiments**: the experiment catalog lists Operations Challenges and opens
  the scenario in Operations Control. Existing guided tracks and their
  progress are unchanged.
- **Intelligence**: warnings and analytics reuse the same real network,
  coverage, resilience, dependency and power data.
- **Design Lab**: "Operate saved design" loads a working-scenario copy of a
  saved design and opens `/operations`; it never overwrites the saved design,
  report or draft.
- **Academy**: the original five missions (33 steps) remain unchanged;
  `ALL_TUTORIAL_MISSIONS` adds the six-step operations mission. Progress storage
  is additive and backward-compatible, and the explanation registry adds
  operations-control, mission-planning and maintenance-scheduling concepts
  (plus priority allocation text in the existing resource-allocation concept).
- **Persistence**: no new server or database is required. Operations state is
  scenario/runtime state; saved scenarios, designs, and Academy progress use
  their existing browser storage keys and are preserved.

## Verification

- `tests/operationsScheduler.test.ts` — simulated-time ordering, same-time tie
  breaking, no duplicate execution, live validation failures, cancellation,
  pause/acceleration, orchestrator auto-pause and reset.
- `tests/operationsAssets.test.ts` — satellite activation/deactivation, power
  depletion and maintenance, station outage/restoration, repositioning and
  capacity changes.
- `tests/operationsResources.test.ts` — priority/proportional/throughput
  allocation, overload/unserved reporting, demand/policy edits, budget
  categories and maintenance preview.
- `tests/operationsMissions.test.ts` — templates, validation, real-window
  evaluation, success/failure paths and determinism.
- `tests/operationsDecisionSupport.test.ts` — rule-based warnings,
  recommendations, isolated tests and explicit apply.
- `tests/operationsChallenges.test.ts` — four definitions/scenarios, live
  evaluation, real Challenge 2 completion and baseline failure behavior.
- `tests/operationsIntegration.test.ts` — store actions, demand seeding, reset,
  saved-design preservation, existing scenario compatibility and the operations
  tutorial.

# CONFLUX Scenarios — Phase 7 & 8 Advanced Multi-Stage Disruptions

Phase 7 introduced four data-driven, multi-stage scenarios and Phase 8 adds
The Hidden Bottleneck, for five data-driven, multi-stage scenarios in total. They reuse the single `SpaceSimulationEngine`, typed event
system, network/capacity/power models, resilience/bottleneck analytics, and
progressive-disclosure UI. There is no separate scenario simulation path.

## Model assumptions and limitations

These are engineering approximations for teaching systems reasoning. They are
labelled as such in the UI and are not physical predictions.

| Mechanism | What is modeled | What is NOT modeled |
| --- | --- | --- |
| **Space weather** | A simplified environmental event affects selected satellites (or all if none listed): power generation × configurable multiplier, power consumption × configurable multiplier, satellite capacity × configurable multiplier, temporary `degraded` status, and link capacity degradation. Duration and automatic recovery are on simulated time. | No solar flux, geomagnetic indices, particle transport, orbit determination error, radiation damage, or satellite-specific space-weather response model. |
| **Communication interference** | Selected ground-station regions (or all) receive link capacity × multiplier for the duration. Stations can be made temporarily unavailable (`failed` with `failureKind: "temporary"`), distinct from permanent manual failures. Demand is unaffected. | No RFI/electromagnetic propagation, spectrum sharing, antenna patterns, or jammer geometry. Region selection uses each station's configured `region`. |
| **Orbital congestion** | Deterministic altitude shells, count per shell, spherical-shell density in satellites per billion km³, busiest shared orbital plane per shell, and configurable user thresholds (warning/high density and plane population). | **Not a collision-probability or conjunction-assessment model.** No object-size distribution, relative-velocity flux, covariance, or debris evolution. Density is reported only as an indicator. |
| **Demand surge** | A demand multiplier and additive Mbps offset for selected ground-station regions (or all nodes) for a duration. It changes offered demand inside the existing local capacity-allocation model. | No traffic routing, queueing, session admission control, or dynamic flow rebalancing beyond existing per-node demand. |
| **Recovery** | Environmental effects expire on simulated time. Temporary interference outages end automatically when the effect ends (if the station is still operational). Satellites return from `degraded` to `operational`; power reserves remain changed unless restored. Scenario recovery time is the first observed simulated time when no effects remain and operational satellites/stations are at least baseline with unserved demand no higher than baseline. | No separate multi-stage repair process; restoration is immediate at current geometry/status after the effect expires or after a user action. |

Effects are held in `SimulationState.environmentalEffects` and applied only
through the existing event pipeline, power stepping, and network calculations.
Every scheduled event is deterministic for the same initial state and event
sequence.

## Scenario schedule rules

Defined in `lib/scenarios/advancedScenarios.ts` and validated by
`lib/simulation/environment/scenarioRun.ts`.

- Each entry has a unique `id`, `label`, `kind`, explanatory text, and either an
  absolute `atSimSeconds` or a relative `afterEventId` + `delaySeconds`.
- `dependsOnEventIds` gates firing. A dependency that fails or is skipped causes
  the dependent entry to be skipped deterministically.
- Events fire in simulated time only, sorted by resolved due time then id. If a
  dependency finishes later than the entry's nominal time, the event is recorded
  at the later time so history stays chronological.
- Scenario ids are deterministic: `scenario-<scenarioId>-<scheduleId>`,
  `auto-<kind>-ended-<effectId>`, and
  `auto-scenario-completed-<scenarioId>`.
- User interventions use the normal application actions (restore, capacity,
  demand, add/remove, orbit change) and are recorded with `source: "user"`.
  Scenario events use `source: "scenario"`; automatic endings/completion use
  `source: "automatic"`.
- A scenario completes when its full duration has elapsed and every scheduled
  entry has fired or been skipped. Completion pauses the clock and freezes the
  scenario at its completion boundary so results and objectives stay stable;
  user interventions still apply at that boundary and update the evaluation.

## Advanced scenario registry (five scenarios)

Phase 11 also registers four operations challenge scenarios under
`lib/scenarios/operationsScenarios.ts` (see `docs/OPERATIONS.md`); they start
with an operations layer and are listed in Operations Control and the
experiment catalog.

## The five advanced scenarios

All use the shared 12-satellite demonstration constellation and six regional
ground stations unless noted. Ids are exported from
`lib/scenarios/advancedScenarios.ts` and exposed through
`lib/scenarios/scenarioRegistry.ts`.

### 1. The Solar Storm (`advanced-solar-storm`)

**Question:** How does an external environmental event degrade a distributed
satellite network, and how quickly can it recover?

- Initial: 12 satellites at 650 Wh each (above the 500 Wh operational threshold),
  6 ground stations, normal links and demand.
- Schedule: at T+30 s, space weather starts for 600 s. Nine selected satellites
  are affected: generation ×0.2, consumption ×2, capacity ×0.55; a fraction of
  links also suffer capacity degradation. At T+630 s the effect expires
  automatically.
- Completion: 900 s.
- Objectives: all 12 satellites operational; zero degraded satellites; minimum
  satellite battery ≥ 500 Wh; all 6 ground stations operational; unserved demand
  ≤ 0.1 Mbps.
- Failure condition shown to the user: operational satellites ≤ 4.
- Expected emergent behavior from the current model: impacted satellites become
  degraded, multiple links degrade, battery reserves fall (≈ 650 → 568 Wh in
  the default run), and recovery is recorded 600 s after onset. No scripted
  collapse.

### 2. The Global Communications Crisis (`advanced-comms-crisis`)

**Question:** How do demand growth, interference, and a station failure interact
in a capacity-limited regional network?

- Initial: 12 satellites, 6 stations at 300 Mbps capacity.
- Schedule:
  1. T+30 s — multi-region demand surge (×3 demand +80 Mbps) across all six
     station regions for 150 s (ends T+180 s).
  2. T+60 s — communication interference over Europe, Asia, and Oceania:
     link capacity ×0.35 for 120 s (ends T+180 s).
  3. T+90 s — Tokyo ground station fails; depends on the interference event.
- Completion: 300 s.
- Objectives: all 6 ground stations operational; at least 2 ground-connected
  satellites; zero overloaded links; unserved demand ≤ 0.1 Mbps.
- Failure condition: zero operational ground stations.
- Without intervention, restoring Tokyo requires a user action. With a real
  restore at T+120 s the default model records recovery at T+180 s (90 s after
  the last disruption onset) and objectives are achievable; measured peaks
  during the crisis include unserved demand and overloaded links.

### 3. The Congested Orbit (`advanced-congested-orbit`)

**Question:** How does adding satellites to one orbital region change density
indicators and constellation design trade-offs?

- Initial: configurable constellation (defaults: 3 planes × 4 satellites at
  600 / 850 / 1,200 / 1,500 km, plus a 16-satellite cluster group). The default
  initial state is 12 satellites in three planes and four altitude shells.
- Schedule: 16 `SATELLITE_ADDED` events at T+30 s add the cluster in the
  850 km plane (total 28 satellites at completion).
- Completion: 150 s.
- Objectives: at least 24 satellites; highest shell density ≤ 0.09 /bn km³; at
  most 1 congested region under scenario thresholds; ground-connected satellite
  fraction ≥ 0.3. Removing four cluster satellites brings the default run within
  the density threshold.
- Failure condition: 3 congested regions.
- Configuration: `loadScenario(id, { congestedOrbit: { planeCount,
  satellitesPerPlane, clusterSatellites } })`. Inputs are validated
  (`RangeError`) before any runtime is replaced. User threshold overrides live
  in `interfaceStore` (`congestionThresholds`), affect indicators and the 3D
  layer, and do not mutate the stored scenario or objective thresholds.
- Explicit boundary: congestion indicators do **not** predict collisions. The
  assessment object carries `collisionRiskModeled: false` and the UI states this.

### 4. The Compound Failure (`advanced-compound-failure`)

**Question:** How do several infrastructure disruptions combine through network
dependencies, and which remaining components are critical?

- Initial: 12 satellites, 6 stations at 250 Mbps capacity (functioning but
  imperfectly redundant).
- Schedule:
  1. T+30 s — strategic satellite `demo-sat-03` disabled.
  2. T+70 s — Tokyo ground station fails (depends on the satellite event).
  3. T+110 s — demand surge ×3 +100 Mbps across all nodes for 90 s (ends
     T+200 s).
- Completion: 260 s.
- Objectives: all 12 satellites operational; all 6 stations operational; at least
  6 active links; unserved demand ≤ 0.1 Mbps.
- Failure condition: zero operational ground stations.
- Without intervention the default run ends with objectives unmet (for example
  active links below 6). Restoring the satellite and station at T+120 s makes all
  objectives achievable and records recovery at T+200 s. Consequences come from
  the actual graph and capacity model; nothing forces a collapse.

### 5. The Hidden Bottleneck (`advanced-hidden-bottleneck`)

**Question:** Can you identify and eliminate a hidden network vulnerability
before a major disruption occurs, and does the redesigned system perform better
under the actual engine metrics?

- Initial: 12 satellites and 6 ground stations at 600 Mbps capacity, with
  inter-satellite links enabled as in the Global Ground Network. The network is
  operationally online but imperfectly redundant: at the scenario start only
  `gs-tokyo` has an active satellite path (links `demo-sat-10 ↔ gs-tokyo`,
  `demo-sat-07 ↔ demo-sat-10`, and `demo-sat-05 ↔ demo-sat-12`), so the gateway
  is a hidden single point of failure. The bottleneck is not scripted; it
  emerges from visibility and the active graph.
- Schedule: T+90 s — predefined `GROUND_STATION_DISABLED` disruption disables
  `gs-tokyo` with the reason "the hidden Tokyo gateway fails". Its links are
  removed and connectivity recalculates.
- Completion: 210 s.
- Objectives (all evaluated with actual engine metrics at completion):
  operational ground stations ≥ 6, ground-reachable satellites ≥ 3, active
  links ≥ 7, unserved demand ≤ 0 Mbps.
- Failure condition: zero ground-reachable satellites.
- Investigate: open **Infrastructure Intelligence**, inspect dependency
  profiles and criticality, run station-removal tests (or the pair sweep), then
  identify the critical gateway and its dependent satellites.
- Intervene before T+90 s using real engine actions: add a ground station under
  a dependent satellite's footprint, add a satellite, modify station capacity,
  or change orbits/demand. Interventions are recorded as user events; a
  pre-disruption user intervention completes the extra progress step in
  `experimentProgress.ts`.
- Evaluation examples from actual runs: without intervention the completed run
  ends at 5 operational stations, 2 ground-reachable satellites, 6 active links
  (objectives unmet). Adding one properly placed backup station under
  AURORA-10 (`demo-sat-10`) at T+30 s yields 6 operational stations, ≥ 3
  ground-reachable satellites, ≥ 7 active links, and zero unserved demand
  (objectives met). Restoring Tokyo after the outage is allowed but, by itself,
  does not add pre-disruption redundancy.
- Scenario integration: `lib/scenarios/intelligenceFocus.ts` supplies
  investigation prompts and suggests the Stress Testing tab; the workspace
  shows a scenario investigation banner. The guided track
  `advanced-hidden-bottleneck` and `getPrimaryTrackForScenario` connect the
  scenario to experiments.
- Scenario comparison: the Scenario panel results summary and
  `buildScenarioPhaseComparison` compare actual recorded metrics; the
  intelligence recommendation tests and stress tests are isolated and do not
  change the scenario run.

## Objectives and results

`lib/scenarios/scenarioEvaluation.ts` evaluates each objective with the existing
metrics plus orbital congestion indicators. It never computes an arbitrary
"score".

- Each objective stores a label, metric id, comparison operator, threshold, unit,
  and plain-language criterion. `criteriaExplanation` lists exactly what was
  checked and the observed value.
- `buildScenarioResults` returns: initial system condition, major disruptions
  (scenario/automatic events only), lowest observed values, final system
  condition, unserved demand, disconnected infrastructure/components, recovery
  summary, highest bottleneck nodes/links, objectives status
  (`achieved` / `not-achieved` / `in-progress`), criteria explanation, and
  user interventions separately from scenario events.
- Lowest observed values are tracked incrementally by the engine's
  `observeScenarioRun`, not by re-simulating history.

## Comparison with the existing analysis system

- Scenario definitions can be converted to an `InfrastructureConfiguration` and
  compared with alternative configurations through
  `compareScenarioWithConfiguration`, which reuses `compareConfigurations` under
  shared epoch and evaluation times and lists configuration differences
  (added/removed satellites and stations, capacity changes, orbit changes).
- `buildScenarioPhaseComparison` compares observed scenario phases (initial,
  disruption, final) and explicitly sets `comparingEquivalentConditions: false`
  with an explanation that phases are different simulated times and conditions.
- The Analysis workspace Compare tab lists the registered scenarios and compares
  configurations under equivalent conditions using the existing Phase 5 engine.
  Scenario results do not invent a different optimizer or resilience metric.

## Interface and visualization

- `components/scenarios/ScenarioPanel.tsx` (inside the Infrastructure panel when
  an advanced scenario is active): concise briefing, objectives/progress,
  active effects, intervention shortcuts using real store actions, timeline,
  congestion controls for the congested orbit, model-assumption explanation, and
  a completion results summary. Advanced inputs live inside `Collapsible`
  sections.
- `ScenarioTimeline.tsx` shows scenario start, pending/fired scheduled events,
  active disruptions, recovery, user interventions, and completion, with source
  badges and a note that this is an event history, not a scrubber. No fake time
  scrubbing control is rendered.
- `CongestionOverview.tsx` shows shell counts/density, shared-plane occupancy,
  threshold status, and validated threshold/population inputs.
- Phase 8 adds the `/intelligence` Infrastructure Intelligence workspace with
  Overview, Dependency Explorer, Vulnerability Assessment, Stress Testing, and
  optional Network Topology. Scenario-specific investigation prompts appear as
  guidance only; the analysis panels and recommendations read from the live
  simulation snapshot and never script findings.
- Optional 3D layers added across Phase 7 and 8 (all default off except
  `environmentalEffects`): `disconnectedComponents`, `degradedCoverageAreas`,
  `congestedOrbitalRegions`, `criticalInfrastructure`,
  `vulnerableInfrastructure`, `dependencyConnections`, `capacityBottlenecks`,
  and `coverageWeaknesses`. Existing layers remain. Toggles are
  presentation-only and never change simulation state.
- 3D states: normal, degraded (amber/ring), temporary outage (dashed/ring),
  permanent failure (red), recovery (halo/tint), overloaded links (warn),
  affected infrastructure, environmental event halos/rings, disconnected nodes,
  degraded coverage patches, and congested orbital shells. All are derived from
  engine metrics/statuses, not scripted effects.
- Academy copy lives in `lib/tutorial/explanationRegistry.ts`:
  `space-weather`, `communication-interference`, `orbital-congestion`,
  `demand-surge`, `advanced-scenarios`, plus interface explanations for
  `scenario-panel`, `scenario-timeline`, `scenario-congestion`, and
  `scenario-results`.

## Operations challenge scenarios (Phase 11)

Four registered scenarios carry an `operationsSetup`, scheduled scenario events
and fixed challenge criteria. They are loaded in Operations Control or from the
Operations Challenges section of `/experiments`:

| Scenario id | Challenge | Period / step / telemetry |
| --- | --- | --- |
| `ops-scenario-72h-communications` | The 72-Hour Communications Mission | 72 h / 60 s / 1 h |
| `ops-scenario-emergency-activation` | Emergency Network Activation | 4 h / 30 s / 300 s |
| `ops-scenario-maintenance-without-blackout` | Maintenance Without Blackout | 12 h / 60 s / 600 s |
| `ops-scenario-resource-allocation-crisis` | Resource Allocation Crisis | 8 h / 30 s / 300 s |

Scenario events use the typed operations scheduler; criteria are evaluated by
`lib/operations/challenges/operationsChallenges.ts` from real telemetry and final
state. Loading a scenario replaces the active runtime state only; saved designs,
experiments and Academy progress are untouched.

## Adding a future scenario

1. Define the data in `lib/scenarios/` using the existing `ScenarioDefinition`
   shapes. Put `AdvancedScenarioDefinition` metadata under `advancedScenario`
   (objectives, schedule entries, completion duration, failure condition,
   congestion config if needed, model assumptions, hints).
2. Reuse existing `ScenarioEventPayloads`. If a new event type is truly needed,
   add it to `types/simulation.ts`, the exhaustive record in
   `SimulationEvent.ts`, and validation in `failures/eventValidation.ts`; apply
   it through `processEventSequence` in `SpaceSimulationEngine`.
3. Register summary metadata and a fresh builder in
   `lib/scenarios/scenarioRegistry.ts` (advanced ids and `isAdvancedScenario`).
4. Add a guided track in `lib/scenarios/guidedExperiments.ts`; progress is
   derived from `evaluateScenarioObjectives` in
   `lib/scenarios/experimentProgress.ts` — no UI hardcoding.
5. Add tests for initialization, scheduling/order/dependencies, determinism,
   objectives/results/interventions, and completion; add component tests for any
   new UI.
6. Update this file, `docs/SIMULATION_MODELS.md`, `docs/ARCHITECTURE.md`,
   `docs/DEVELOPMENT_ROADMAP.md`, `docs/DECISIONS.md`, `README.md`, and
   `AGENTS.md`.

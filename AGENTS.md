# AGENTS.md — CONFLUX

Guidance for AI coding agents and developers working in this repository. Read this
file, `docs/ARCHITECTURE.md`, and `docs/SIMULATION_MODELS.md` before changing
simulation code.

## Project purpose

CONFLUX ("Understand the systems that shape our world") is an interactive
complex-systems simulation platform for students. The first environment is
**Space Infrastructure**: Earth, satellites, orbital planes, ground stations,
inter-satellite and satellite-to-ground links, disruptions, coverage, and
resilience. The application must behave like a real mission-analysis tool, not a
visual mockup.

## Non-negotiable principles

1. **Functional correctness before visual polish.** Never draw a simulation
   feature before its model exists. Satellite motion must come from orbital
   mechanics. Links must come from visibility and network rules. Earth rotation
   comes from the GMST model.
2. **Simulation logic stays out of React and Zustand.** `lib/simulation/**` is
   pure TypeScript. It must not import React, Next.js, Zustand, or Three.js.
   Components render data; stores host and orchestrate state.
3. **Mathematical transparency.** Document every model, assumption, unit, and
   limitation in `docs/SIMULATION_MODELS.md`. Label illustrative effects (scene
   lighting, star field, textures) as such.
4. **Deterministic behavior.** Results depend on initial state, simulation
   time, and explicit event sequences — never on frame rate, wall-clock time, or
   unseeded randomness. Randomized scenarios need explicit seeds.
5. **Performance with separation of concerns.** The render loop may read the
   clock every frame. React readouts use throttled snapshots (10 Hz). Do not
   subscribe React components to per-frame updates.
6. **Maintainability.** Small focused modules, strict TypeScript, no duplicated
   calculations, no monolithic components, no unnecessary dependencies.

## Architecture at a glance

```text
app/ (routes, server components)
  └─ components/ (presentation, client components)
       ├─ hooks/ ── store/ ── lib/storage/ (persistence adapters)
       │                └── lib/simulation/ (pure engine + clock, no UI deps)
       └─ components/space/ (React Three Fiber scene, reads clock per frame)

types/ (dependency-free domain contracts)
lib/simulation/core/       clock, config, state factory, engine contract, events, orchestrator
lib/simulation/space/      coordinate transforms, orbital mechanics, ground stations,
                           visibility, space engine
lib/simulation/network/    communication graph, demand/capacity allocation, network model/metrics
lib/simulation/failures/   power model, event validation, consequence evaluation, comparison
lib/simulation/environment/ environmental effect helpers, scenario schedule/run state, orbital congestion
lib/simulation/analysis/   resilience, coverage, bottlenecks, isolated evaluation, disruption tests, comparison
lib/simulation/optimization/ candidate generation, deterministic greedy optimizer, worker protocol
lib/simulation/shared/     constants, random, units, validation, type re-exports
lib/scenarios/             scenario definitions (demonstration, Global Ground Network, experiments A/B/C and D,
                           advanced solar storm/comms crisis/congested orbit/compound failure),
                           objective/results evaluation, guided tracks and live experiment progress
lib/operations/            Phase 11 pure operations logic: core config/events/state/scheduler,
                           resources demand model/allocator/resource manager, maintenance
                           planner, analytics, missions/templates/evaluator, deterministic
                           decision support/intervention evaluator, challenges
lib/real-world/            Phase 12 pure real-world data logic: catalog, data-sources (CelesTrak,
                           Space-Track, bundled snapshot), ingestion (GP/TLE parsers, validator,
                           cache, service), propagation (satellite.js SGP4, explicit transforms,
                           service), tracking (observer geometry, pass predictor, tracker,
                           playback clock), provenance, analytics, comparison, digital-twin
                           (assumptions, factory, isolated manager), experiments, intro
lib/sustainability/        Phase 13 pure orbital sustainability logic: catalog (objects,
                           classification, registry), environment (regions, density, population),
                           propagation (SGP4 reuse + two-body Kepler), conjunction (broad phase,
                           closest approach, relative motion, records, screening, separation
                           series), avoidance (maneuver model/planner/evaluator, comparison),
                           debris (seeded fragmentation, generation, propagation, registry,
                           bounded cascade, impact), sustainability (scenario, population
                           evolution, metrics, comparison, mitigation, cleanup challenge),
                           analytics (population/conjunction/sustainability, findings, design
                           check), experiments (four guided tracks)
lib/simulation/space/twoBodyKepler.ts  elliptic two-body Kepler extension used for hypotheticals,
                           fragments, and post-maneuver trajectories
types/sustainability.ts    Phase 13 orbital object, environment, conjunction, maneuver, debris,
                           scenario, challenge, analytics, and experiment contracts
lib/tutorial/              pure Academy tutorial engine, missions, operations mission,
                           observation projection, explanation registry, tutorial storage adapter
lib/geography/             Phase 16 geographic data and transforms (no React/Zustand):
                           coordinateTransforms wrappers, presentation-only solarPosition,
                           Natural Earth datasets, geographicLookup, elevationData, terrainConfig
lib/rendering/             Phase 16 Earth rendering config/materials (Three allowed, no stores):
                           earthShaders, earthMaterials, textureManager, renderingQuality,
                           levelOfDetail, earthViewModes
workers/                   Web Worker entry for optimization
lib/format/                display-only time and geographic formatting
```

Dependency direction: `app → components → hooks → store → lib → types`.
`lib/simulation`, `lib/scenarios`, and `lib/storage` never import upward or
from React/Next/Three. `store/simulationStore.ts` owns the `SimulationClock`
instance and the `SimulationOrchestrator` (clock + `SpaceSimulationEngine`),
and publishes snapshots; it contains no physics.

See `docs/ARCHITECTURE.md` for module responsibilities and data flow.

## Phase 15 architecture — four environments

The primary navigation has exactly four environments: **Simulation**
(`/simulation`), **Engineering** (`/engineering`), **Intelligence**
(`/intelligence`), and **Explore** (`/explore`). The landing screen is `/`.
Internal tools live in contextual sub-navigation, not the sidebar:

- Engineering: Infrastructure Designer (`?tool=designer`), Mission and Operations
  Planner (`?tool=planner`), Optimization Laboratory (`?tool=optimization`).
- Intelligence: System Analysis (`?section=analysis`), Resilience and Risk
  (`?section=resilience`), Autonomous Systems (`?section=autonomy`).
- Explore: Real-World Space (`?section=real-world`), Space Sustainability
  (`?section=sustainability`), Academy and Experiments (`?section=academy`,
  `&view=experiments`).

Rules for future work:

- Do not add new primary sidebar entries. Add a contextual tool or section inside
  the appropriate environment instead.
- Reuse the existing workspace components and stores. Never create a second copy
  of simulation, analytics, design, operations, autonomy, real-world, or
  sustainability state.
- Navigation metadata belongs in `lib/navigation/environments.ts` and is
  presentation-only. Active environment resolution must handle legacy routes
  (`/design`, `/operations`, `/analytics`, `/autonomy`, `/real-world`,
  `/sustainability`, `/academy`, `/experiments`).
- Contextual inspections belong in the Simulation Inspect tab
  (`components/infrastructure/*Inspector.tsx`). Only show sections meaningful
  for the object; all actions must call real existing functionality.
- Cross-environment jumps must preserve the active simulation runtime and use
  shared selection state (`hooks/useInspectInSimulation.ts` is the reference).
- Preserve existing storage keys and schemas. Recent work uses the separate
  versioned `conflux.recent-work.v1` key and safe fallback validation.
- See `docs/WORKSPACE_CONSOLIDATION.md` for the full feature mapping and
  compatibility rules.

## Phase 16 architecture — high-fidelity Earth rendering and geography

Rendering and geographic data are presentation/inspection systems only. Never
feed terrain, clouds, atmosphere, solar direction, texture coordinates, or
geographic overlays into orbital mechanics, visibility, link, power, or
coverage calculations. The globe consumes simulation data; it must not become
the source of physical calculations.

Rules for future work:

- Preserve coordinate conventions. `lib/geography/coordinateTransforms.ts` wraps
the existing simulation transforms; do not create a second ECI/ECEF/geodetic
convention. Earth-fixed overlays build local positions with
`geodeticDegreesToEarthLocal` and stay inside the GMST-rotated Earth group.
Surface clicks must use raycast points and `scenePointToGeodeticAtTime`, never
approximate screen-space coordinates.
- `lib/simulation/**` must not import `lib/geography/**`, `lib/rendering/**`,
Three.js, React, or Zustand. Elevation inspection is the explicit
`sampleElevationMeters` service and is not geometry or physics input.
- Keep quality tiers, LOD, texture loading/disposal, shader materials, and
the presentation-only solar model in `lib/rendering/**`,
`lib/geography/solarPosition.ts`, and `hooks/useEarthTextures.ts`. Any new
sun/lighting behavior must reuse `solarDirectionScene` so surface, clouds,
atmosphere, and directional light agree.
- `store/earthStore.ts` owns presentation settings (`conflux:earth-settings:v1`),
geographic selection, and camera focus requests. It must not mutate simulation
state. Earth view modes apply layer presets only; geographic selection and
entity selection remain independent.
- Clouds are a static visual approximation driven by simulated time, not live
weather. Do not imply live weather or let clouds affect communications.
Always keep cloud/atmosphere/terrain/night lights/boundaries/grid/labels
independently toggleable and quality-dependent. Do not load 4096 px imagery on
Low/Medium.
- Preserve layer preference compatibility: new layer IDs use
`DEFAULT_LAYER_VISIBILITY` fallback when loading older saved payloads. Keep
`tests/phase16Earth.test.ts` and `tests/phase16Components.test.tsx` passing and
update docs when changing assets or datasets.
- See `docs/EARTH_RENDERING_ARCHITECTURE.md`,
  `docs/GEOGRAPHIC_DATA_SOURCES.md`, and `docs/RENDERING_PERFORMANCE.md`.
  Do not claim measured performance, mobile FPS, or visual verification unless
  it was actually observed.

## Important directories and files

| Path | Responsibility |
| --- | --- |
| `app/page.tsx` | Unified landing screen (`LandingPage`): concise description, Open Simulation CTA, Continue your work, four-environment overview, recommended experiments, Academy link |
| `app/simulation/page.tsx` | Central Simulation environment |
| `app/engineering/page.tsx`, `app/intelligence/page.tsx`, `app/explore/page.tsx` | Consolidated canonical environments; server pages parse `searchParams` and pass initial tool/section/view to wrappers |
| `app/design/page.tsx`, `app/operations/page.tsx`, `app/analytics/page.tsx`, `app/autonomy/page.tsx`, `app/real-world/page.tsx`, `app/sustainability/page.tsx`, `app/academy/page.tsx`, `app/experiments/page.tsx` | Legacy compatibility wrappers/deep-link routes; keep them functional for tutorials, saved links, and existing flows |
| `lib/navigation/environments.ts`, `lib/navigation/environmentUi.ts` | Four-environment metadata, parsers, href builders, legacy route map, active environment resolution, safe query-param helper |
| `lib/storage/recentWorkStorage.ts` | Separate versioned `conflux.recent-work.v1` store with validation/safe fallback; does not alter existing storage keys |
| `lib/storage/savedScenarioConfiguration.ts` | Save/load conversion between Simulation runtime/working scenarios and the existing `conflux.scenarios.v1` schema; Digital Twin → working-scenario conversion |
| `components/environments/` | `EnvironmentFrame` (sub-nav/layout), `EngineeringEnvironment`, `IntelligenceEnvironment`, `ExploreEnvironment` wrappers with shared-state mode synchronization |
| `components/landing/LandingPage.tsx` | Unified starting screen with resume card, environment overview, recommended experiments, and Academy entry |
| `components/simulation/SimulationTopBar.tsx`, `SimulationToolPanel.tsx`, `SimulationWorkspace.tsx` | Compact Simulation top bar (name, status, save/load, time, controls, speed, Tools), collapsible tool panel (layers/settings/scenario/disruptions/history/analysis), viewport-first layout |
| `components/infrastructure/AgentInspector.tsx`, `GroupInspector.tsx`, `InfrastructurePanel.tsx` | Contextual inspectors for agents and orbital-plane groups, related-agent relationships, and integration into the Simulation Inspect tab |
| `hooks/useInspectInSimulation.ts` | Cross-environment selection + Simulation jump preserving simulation state; vulnerability/node-key selection helpers |
| `components/autonomy/` | `AutonomyWorkspace`, `AgentNetworkPanel`, `AgentConfigurationPanel`, `MissionCoordinationPanel`, `DecisionAnalysisPanel` (timeline, decision inspector, real SVG coordination graph, audit/adaptation), `AutonomyLaboratoryPanel` (create agent/task, Digital Twin experiments, isolated comparisons, guided experiments, metrics), `TutorialPanel`, `agentUi` |
| `store/autonomyStore.ts` | Phase 14 active/Digital Twin/isolated runtime orchestration, command ports, agent/task creation, policy/constraints/autonomy updates, approvals/rejections/overrides, comparisons, experiment activity, tutorial state |
| `types/agents.ts` | Phase 14 agent, observation, candidate, decision, policy, message, task, approval, audit, metrics, comparison, experiment, command-port contracts |
| `lib/agents/` | Pure deterministic agent system: `core` (catalog, lifecycle, runtime), `observation`, `decisions`, `communication`, `authorization`, `tasks`, `coordination`, `policies`, `evaluation` (metrics, isolated policy comparison, design autonomy), `experiments` (four experiments and tutorial evaluator) |
| `app/api/real-world/catalog/route.ts` | Server-only catalog API: whitelisted sources, CelesTrak-only whitelisted group queries (active/debris/rocket-bodies and three debris clouds, capped at 300 sampled records with warning), per-source 2 h memory cache, server-only Space-Track credentials, `no-store`, labeled fallback |
| `components/sustainability/` | `SustainabilityWorkspace` (dominant 3D Earth, overlay overview/layers/time controls/legend, marker-cap note, five-tab aside, UTC playback), `SustainabilityScene` (R3F objects, trajectories, bands, conjunction pair), `EnvironmentPanel` (catalog/density/debris, object inspector/compare, region summaries, debris lab/cascade), `ConjunctionPanel` (screening form/progress/cancel, event list, inspector with relative encounter projection, separation-vs-time, three explanation levels, JSON report export), `AvoidancePanel` (isolated maneuver configuration/evaluation/comparison/saved proposals), `SustainabilityPanel` (scenarios A–D, metrics, comparison, Clean Up Earth's Orbit challenge), `ExperimentsPanel` (four guided experiments, action-based progress), `ui` |
| `store/sustainabilityStore.ts` | Phase 13 workspace state: real catalog load/adoption (immutable snapshots), isolated hypothetical objects/fragments, filters/layers/selection, async screening job/progress/cancel, inspector series, isolated maneuver proposals, debris events/cascade, sustainability scenario/policy runs, cleanup challenge, experiment activity; no physics in store |
| `components/analytics/SustainabilityPanel.tsx` | Shared-metric Sustainability analytics tab reading the sustainability store (scenario/policy/cleanup results and environment snapshot) |
| `components/intelligence/SustainabilitySignalsSection.tsx` | Intelligence Overview orbital sustainability findings from loaded sustainability objects and latest screening result |
| `components/operations/AvoidanceManeuverReview.tsx` | Read-only Operations Resources tab panel showing the latest isolated maneuver evaluation vs operational budget constraints; never auto-books or auto-applies |
| `app/academy/page.tsx` | CONFLUX Academy catalog route (five core guided missions plus the Operations Control tutorial, progress, replay/reset, concept links) |
| `components/analytics/` | Overview, Bottlenecks, Optimize, My Design, Compare, Time Series panels, Recharts charts, 3D visual helpers, formatting (Optimization/Design/Comparison/Time Series lazy-loaded in `ResilienceWorkspace`) |
| `components/intelligence/` | `IntelligenceWorkspace` (Overview, Dependencies, Vulnerabilities, Stress Testing, optional Topology tabs; scenario investigation banner; 3D layer handoff), `OverviewPanel`, `DependencyExplorerPanel`, `VulnerabilityAssessmentPanel`, `StressTestingPanel` (chunked batches, progress/cancel, custom simultaneous failures), `TopologyPanel` (deterministic SVG graph + inspector handoff), `RecommendationList` |
| `components/design/` | Phase 9 `DesignLaboratory` (five stages, library, toolbar, scene panel, preview time, placement mode), `DesignScene` (separate R3F preview reading only the draft), `ObjectivesStage`, `InfrastructureStage`, `OrbitalNetworkStage`, `SimulateStage`, `EvaluateCompareStage`, `OrbitEditor`, `GeographicPicker`, `DesignChallengePanel`, `DesignOptimizerPanel`, `DesignReportView`, `DesignComparisonPanel`, `ui`, `useDesignEditing`; "Operate saved design" working-scenario handoff to `/operations` |
| `components/operations/` | `OperationsWorkspace` (dominant viewport, six-metric overview, time controls, operations panel tabs, event notifications, guided tutorial launcher), `AssetsPanel`, `SchedulePanel`, `MaintenancePanel`, `MissionPanel`, `ResourcesPanel`, `SupportPanel`, `AnalyticsPanel`, `ChallengesPanel`, `InterventionOutcomeCard`, `ui` |
| `components/real-world/` | `RealWorldWorkspace` (viewport, playback controls, six-metric overview, tabs, experiments/intro), `RealWorldScene` (R3F shared Earth/scene, real markers/orbits/observer/compare highlight), `CatalogPanel`, `SelectedSatelliteInspector`, `PassesPanel`, `AnalyticsPanel`, `ComparePanel`, `DigitalTwinScene`, `DigitalTwinPanel`, `ExperimentsPanel`, `SourcePanel`, `RealWorldIntro`, `ui` |
| `components/experiments/` | `ExperimentCatalog` (compact discovery and start flow for thirteen guided tracks: title, one-sentence description, learning objective, difficulty, live progress, reset; mobile selector; config, steps, and results behind disclosures; orbital population config for the congested orbit) and `ExperimentRibbon` (compact active-track strip above the viewport) |
| `components/scenarios/` | `ScenarioPanel` (advanced scenario briefing, live objectives/active effects, intervention shortcuts, timeline, congestion controls, results summary, model assumptions), `ScenarioTimeline` (event history with source badges, no fake scrubber), `CongestionOverview` (density/plane indicators, validated user thresholds and population restart) |
| `components/education/` | `ExplanationButton` + `openExplanationForUser`, shared `ExplanationDialog`, persistent non-blocking `WhatAmILookingAt` inspect/search help panel |
| `components/tutorial/` | `TutorialProvider` (observation bridge and annotated-control click listener), `TutorialOverlay` (spotlight card, pause/exit, progress, mission-complete actions), `AcademyCatalog`, `useAcademyLauncher` (real scenario loading + entry routing) |
| `components/onboarding/` | Non-blocking, dismissible/reopenable first-time `OnboardingDialog` with three entry points: Start Learning (introductory tutorial), Explore a Simulation (The Missing Satellite), and Start Building (Infrastructure Designer baseline), plus Skip for now |
| `components/ui/` | Shared `StatusBadge`/`LinkStatusBadge`, `ConfirmDialog`, `ToastRegion`, and accessible `Collapsible` disclosure |
| `components/layout/` | App shell (records canonical environment for recent work), four-entry primary `Navigation`, `Sidebar`, and compact `Header` (route title, help/guide/reset, UTC clock) |
| `components/simulation/` | Viewport-first workspace composition, compact top bar and collapsible tool panel, viewport with docked Layers and Legend/view info, compact controls, timeline, and status metrics |
| `components/space/` | `EarthScene` (client-only), `Earth`, `SpaceEnvironment`, `SatelliteLayer`, `Satellite`, `OrbitalPath`, `GroundStationLayer`, `GroundStationMarker`, `CommunicationLinkLayer`, `CommunicationLink`, `CoverageLayer`, `PreviewInfrastructureLayer`, `IntelligenceOverlayLayer` (dependency lines, bottleneck halos, coverage weakness points), `AgentOverlayLayer` (agent rings, actual message/coordination lines, selected/alert labels), `satelliteVisuals` (category/plane colours), `networkVisuals` (station/link colours), scene constants |
| `components/infrastructure/` | `InfrastructurePanel` (scenario selector, Inspect/Manage/Network tabs, selected-object inspector, collapsed Disruptions and analysis; fixed bottom sheet below `lg`), `SatelliteManager` + `SatelliteForm`, `SatelliteInspector` (visible Altitude/Period/Inclination/Active links/link state; orbit/position/editor and power/connections disclosures), `OrbitEditor`, `NetworkInspector` (connectivity status, key stats, visible Connections list; detailed components/nodes disclosure), `GroundStationManager`, `GroundStationInspector`, `GroundStationForm`, `DisruptionPanel`, `EventHistory`, `DisruptionAnalysis`, `LinkInspector` |
| `lib/simulation/core/SimulationClock.ts` | Deterministic fixed-step clock |
| `lib/simulation/core/SimulationEngine.ts` | Environment-agnostic engine contract |
| `lib/simulation/core/SimulationOrchestrator.ts` | Binds clock steps to engine steps; throttles snapshots |
| `lib/simulation/core/SimulationEvent.ts` | Typed event builders and guards |
| `lib/simulation/space/coordinateTransforms.ts` | Geodetic ↔ ECEF ↔ ECI ↔ scene, `eciToGeodetic` |
| `lib/simulation/space/orbitalMechanics.ts` | Two-body circular propagation, period/speed, altitude ↔ radius conversion, validated orbit configuration, path sampling, plane keys |
| `lib/simulation/space/groundStations.ts` | Validated ground-station builder and edits, geodetic → ECEF/ECI positions, local upward vector, deterministic ids |
| `lib/simulation/space/visibility.ts` | Satellite-ground elevation/range/LOS rules, segment-sphere Earth obstruction, satellite-satellite visibility |
| `lib/simulation/space/satellites.ts` | Validated satellite builder, deterministic unused-id helper, partial change application used by satellite CRUD events/forms |
| `lib/simulation/network/communicationGraph.ts` | Pure graph structure and algorithms: nodes/edges, neighbors, components, reachability, latency-weighted Dijkstra, Tarjan articulation points/bridges, Brandes undirected betweenness |
| `lib/simulation/intelligence/` | Phase 8 pure analysis engine: `hypothetical` (isolated draft evaluation reusing `computeNetwork`/resilience), `dependencyAnalysis`, `criticality`, `vulnerabilityAssessment`, `failurePropagation`, `stressTesting`, `topologyAnalysis`, `recommendations`, `intelligenceEngine` (combined cached report). No React/Three/store imports |
| `lib/simulation/design/` | Phase 9 pure design engine: `designConfig` (defaults, costs, validation, presets, CRUD, classification, fingerprint), `designObjectives`, `designEvaluation` (isolated deterministic report), `designDisruptions` (reuses disruption testing), `designOptimizer` + `designOptimizerText` (constraint-aware greedy local search), `designComparison`, `designChallenges` (four calibrated challenges). No React/Three/store imports |
| `lib/storage/designStorage.ts` | Versioned browser envelope `conflux.designs.v1` for saved designs and reports with corrupt/foreign-data rejection and cascading report deletion |
| `store/designStore.ts` | Design laboratory state: saved designs/reports, working draft, saved fingerprint, evaluation report, challenge evaluations, optimizer proposal; explicit Accept/Reject with stale-fingerprint guard |
| `workers/designEvaluation.worker.ts`, `workers/designOptimizer.worker.ts` | Off-main-thread isolated design evaluation and optimization with progress/cancel; hooks fall back to main-thread scheduling when Workers are unavailable |
| `lib/simulation/analysis/` | Pure resilience/coverage/bottleneck/evaluation/disruption/comparison modules; no React/Zustand/Three imports |
| `lib/simulation/optimization/` | Pure candidate generation, deterministic greedy optimizer, worker protocol |
| `workers/optimization.worker.ts` | Off-main-thread optimizer execution (Phase 5 scenario optimizer) |
| `hooks/useDesignEvaluation.ts`, `hooks/useDesignOptimization.ts` | Worker lifecycle, progress, cancel, main-thread fallback for the design lab |
| `lib/simulation/network/capacity.ts` | Demand overrides, local offered-demand allocation, endpoint capacity constraints, unserved demand |
| `lib/simulation/network/networkModel.ts` | Pair evaluation, failed-link marks, link construction, station lists, demand/overload metrics, graph analysis |
| `lib/simulation/network/connectivityHighlight.ts` | Pure network-connectivity layer highlighting helpers |
| `lib/simulation/failures/power.ts` | Deterministic battery energy stepping, threshold test, net-rate helpers |
| `lib/simulation/failures/eventValidation.ts` | Central payload validation for every event type |
| `lib/simulation/failures/impact.ts` | Pure consequence evaluation, lost links, hypothetical node-removal impact |
| `lib/simulation/failures/comparison.ts` | Baseline/current comparison rows with zero-baseline-safe percent change |
| `lib/simulation/space/SpaceSimulationEngine.ts` | Space engine: stepping/power, network rebuilds, central event/cascade processor, event history, baseline capture, rejection rules |
| `lib/scenarios/demonstrationConstellation.ts` | Seeded 12-satellite / 3-plane demonstration scenario with varied altitudes, inclinations, and categories |
| `lib/scenarios/globalGroundNetwork.ts` | "The Global Ground Network" (12 satellites + 6 regional stations + inter-satellite links enabled) and its default launch variant "Global Ground Network — Expanded" (same assets, 8,500 km inter-satellite range, 15 active links at launch); investigation prompts |
| `lib/scenarios/disruptionExperiments.ts` | Registered Experiments A/B/C built on the Global Ground Network and event engine |
| `lib/scenarios/resilienceExperiment.ts` | Registered Experiment D — Design a Resilient Constellation |
| `lib/scenarios/advancedScenarios.ts` | Five advanced scenarios (solar storm, global communications crisis, congested orbit, compound failure, Phase 8 hidden bottleneck) with schedules, objectives, thresholds, assumptions, validated configurable orbital populations |
| `lib/scenarios/intelligenceFocus.ts` | Scenario-specific investigation prompts/suggested tab & stress test for the intelligence workspace (guidance only) |
| `lib/scenarios/scenarioEvaluation.ts` | Transparent objective evaluation, scenario results summary, incremental phase comparison, equivalent-condition configuration comparison reuse |
| `lib/scenarios/guidedExperiments.ts` | Twelve named guided tracks mapped onto existing registered scenarios (no duplicate scenario implementations) |
| `lib/scenarios/experimentProgress.ts` | Live progress for Experiments A–C derived from event history and current/baseline metrics; advanced progress derived from real objective evaluation |
| `lib/scenarios/scenarioRegistry.ts` | Available scenario summaries (including experiments A–D and advanced scenarios), `isAdvancedScenario`, configurable fresh scenario builder by id |
| `lib/simulation/environment/effects.ts` | Pure matching/aggregation of active environmental effects for satellites, links, and demand |
| `lib/simulation/environment/orbitalCongestion.ts` | Altitude-shell counts/density and shared-plane occupancy indicators; thresholds; explicitly not collision probability |
| `lib/simulation/environment/scenarioRun.ts` | Scenario run factory, schedule/dependency resolution, deterministic ids, observation tracking, validation |
| `lib/simulation/shared/` | Physical constants, seeded PRNG, validation, unit helpers |
| `lib/operations/` | Phase 11 pure operations logic: `core` (config constants, scheduled-event parsing/validation, operations run state/telemetry helpers, deterministic event scheduler), `resources` (demand model, communication allocator, resource manager), `maintenance` (preview/dependencies/alternatives), `analytics` (overview/telemetry series/metrics), `missions` (templates, validation, evaluator), `decision-support` (warnings, recommendations, isolated intervention evaluator), `challenges` (four definitions and evaluation). No React/Three/store imports |
| `lib/real-world/` | Phase 12 pure data/simulation logic. `data-sources` adapters (`CelesTrakAdapter`, `SpaceTrackAdapter`, `BundledSnapshotAdapter`, registry, 20-object snapshot); `ingestion` (`GPParser`, `TLEParser`, `DataValidator`, `CatalogCache`, `DataIngestionService`); `catalog` (`SatelliteRecord` derivations, `CatalogSearch`); `provenance`; `propagation` (`SGP4Propagator` wrapping `satellite.js`, `CoordinateTransform`, `PropagationService`); `tracking` (`ObserverGeometry`, `PassPredictor`, `SatelliteTracker`, `PlaybackClock`); `analytics`; `comparison`; `digital-twin` (`AssumptionRegistry`, `DigitalTwinFactory`, `DigitalTwinManager`); `experiments`; `intro`. No React/Three/Zustand/Next imports |
| `lib/tutorial/tutorialEngine.ts` | Pure progression/validation engine: condition evaluation (action, viewport, selection, panel, parameter change, disruption, metric, optimization, event review, explanation, all/any), simulation requirements, step completion, skip rules, start/replay/pause/resume/exit/continue, optional branching, progress normalization |
| `lib/tutorial/tutorialMissions.ts` | Five core mission definitions (33 steps) with typed targets, completion conditions, hints, concept ids, scenario reuse policies, and skip rules |
| `lib/tutorial/operationsTutorialMission.ts`, `lib/tutorial/allTutorialMissions.ts` | Six-step Operations Control tutorial (`operations-control`, mission order 6) and `ALL_TUTORIAL_MISSIONS` used by the catalog, overlay and engine; `TUTORIAL_MISSIONS` remains the original five for compatibility |
| `lib/tutorial/observation.ts` | Pure `buildTutorialObservation(input)` projection from real simulation/interface/analytics state; shared by the provider and tests |
| `lib/tutorial/explanationRegistry.ts` | Centralized 17-concept registry (all 15 required concepts plus cascading failures and baseline-relative performance) and interface/entity registry with lookup/search helpers |
| `lib/tutorial/tutorialStorage.ts` | Versioned tutorial progress envelope on shared `StorageAdapter`, key `conflux:tutorial-progress:v1` |
| `components/space/earth/`, `components/space/geography/` | Phase 16 presentation layers: high-fidelity Earth surface/terrain/clouds/atmosphere/lighting/camera/quality controls; Natural Earth boundaries/grid/labels/selection marker/inspector/search. No physics; coordinates via `lib/geography/coordinateTransforms.ts` |
| `lib/geography/` | Phase 16 pure geography helpers/data: coordinate wrappers, presentation-only solar position, Natural Earth country/city parsing and lookup, coarse elevation grid, terrain visual config. No React/Zustand; no simulation imports outward |
| `lib/rendering/` | Phase 16 rendering config: GLSL shaders, Three material factories, texture manifest/loader/memory estimate, quality detection, LOD/hysteresis/labels, Earth view mode presets and surface effects. Never imports stores or simulation engine state |
| `public/assets/earth/`, `public/geography/` | Local quality-tiered Earth textures and attribution; lazy 1:50m Natural Earth countries for High quality boundaries |
| `store/` | `simulationStore` (clock + orchestrator + scenario/working-scenario loading with build options + satellite/station/event actions + `syncFromEngine`), `operationsStore` (ensure run, schedule/cancel events, policy/demand edits, missions, isolated intervention tests and explicit apply), `interfaceStore` (workspace mode including `intelligence` and `operations`, inspector tab, selection, 25 layers/preferences, onboarding, explanation/help state, mobile panel state, congestion threshold overrides), `earthStore` (presentation-only quality/effects/mode/geographic selection/camera focus, persisted `conflux:earth-settings:v1`), `feedbackStore` (bounded toasts), `scenarioStore`, `analyticsStore` (workspace UI state preserved across navigation), `tutorialStore` (Academy progress + persisted session recorder), `designStore`, `realWorldStore` (catalog/cache/freshness, search/filter/sort, playback, observer/passes, comparison, isolated Digital Twin manager, experiment activity, intro persistence) |
| `types/` | Domain models: space, network, simulation, scenarios, analysis, `intelligence` (dependency/criticality/vulnerability/stress/propagation/topology/recommendation contracts), `operations` (scheduled events, run state, demand/allocation, missions, warnings/interventions, telemetry, analytics, challenges), `realWorld` (records, source metadata, provenance, freshness, propagation states, look angles/passes, analytics, comparison, Digital Twin assumptions/config/snapshots, experiment activity), design, interface (layers/modes/toasts), tutorial (missions, steps, conditions, observation, explanations, progress) |
| `tests/` | Vitest suites for clock, coordinates, orbital mechanics, ground stations, visibility, graph, network integration, engine, orchestrator, scenarios, config, storage, Phase 5 analytics/optimization/Experiment D, Phase 6 satellite CRUD/layers/guided experiments/working scenario/component tests, Academy engine/persistence/workflow/component tests, Phase 7 environmental effects/advanced scenarios/scenario UI tests, Phase 8 intelligence engine/component tests, Phase 9 design engine/store/challenge/workspace tests, Phase 11 operations scheduler/assets/resources/missions/decision-support/challenges/integration tests, Phase 12 ingestion/provenance/freshness/cache/fallback, SGP4 reference vectors/transforms, tracking/pass prediction, comparison/analytics, and Digital Twin isolation/experiment tests, Phase 13 `sustainabilityEnvironment`, `sustainabilityConjunctionManeuver`, `sustainabilityDebrisModel`, and `sustainabilityIntegration` tests, and Phase 16 `phase16Earth`/`phase16Components` coordinate, solar, geography, elevation, quality/LOD, asset, mode, persistence, inspector, and search tests |
| `docs/` | Architecture, models, roadmap, decisions, scenario reference (`SCENARIOS.md`), operations reference (`OPERATIONS.md`), real-world reference (`REAL_WORLD_SPACE.md`), space sustainability reference (`SPACE_SUSTAINABILITY.md`), UX audit |
| `public/assets/earth/` | Local Earth textures + attribution |

## Coding conventions

- **Strict TypeScript** (`strict`, `noUncheckedIndexedAccess`). Never silence
  type errors with `any`, `@ts-ignore`, or disabled lint rules.
- **Units:** SI internally. Every physical field name carries its unit suffix
  (`semiMajorAxisMeters`, `inclinationRad`, `epochUnixSeconds`,
  `communicationCapacityMbps`, `powerCapacityWh`). Angles are radians. No
  implicit km↔m mixing; use `lib/simulation/shared/units.ts`.
- **Frames:** ECI is the inertial scene frame. See the header of
  `coordinateTransforms.ts` before adding any transform.
- **Validation:** Throw `RangeError` with a clear message for invalid numeric
  inputs (see `lib/simulation/shared/validation.ts`). Do not clamp silently.
  Orbit edits use `createConfiguredCircularOrbit`: altitude 160–100,000 km,
  inclination 0–180°; RAAN and mean anomaly are normalized angles (0–360°).
- **Imports:** Use the `@/` path alias. Named exports for components; the
  `EarthScene` default export exists for `next/dynamic`.
- **Client components:** Add `"use client"` only where hooks, browser APIs, or
  R3F are used. Keep pages as server components when possible.
- **Styling:** Tailwind CSS v4 design tokens live in `app/globals.css`
  (`bg-panel`, `border-line`, `text-ink-muted`, `text-accent`, …). Dark aerospace
  console style; restrained accents; no decorative clutter.
- **Time formatting:** Display-only helpers live in `lib/format/time.ts`; all
  UTC output is locale-independent so SSR and client match.
- **Events:** Add new event types to `SimulationEventPayloads` in
  `types/simulation.ts`; `SimulationEvent.ts` has an exhaustive record that must
  be updated with them, and `failures/eventValidation.ts` must validate their
  payload. Events carry caller-assigned `id`, `occurredAtSimSeconds`, and
  `source`; never use random ids inside engine logic. Automatic secondary events
  use deterministic ids and `causedByEventId`. Do not mutate simulation arrays
  from components or stores; all disruptions must go through typed events and
  the central cascade processor.
- **Network boundary:** Visibility and graph algorithms live only in
  `lib/simulation/space/visibility.ts` and `lib/simulation/network/**`. The
  engine calls `computeNetwork` on its schedule and after accepted events.
  Components may call pure network formatting/summary helpers and pure
  propagation/geodetic transforms for rendering, but never compute visibility or
  graph edges themselves.
- **Ground stations:** Authoritative location is geodetic latitude (rad),
  longitude (rad), and elevation (m). Always use `groundStationEciMeters` /
  `geodeticToEci`; never place a marker with a separate formula. Runtime
  `visibleSatelliteIds` and `activeLinkIds` are derived by the engine and must
  not be set by UI code. Use `createConfiguredGroundStation` and
  `applyGroundStationChanges` for validation (no clamping).
- **Network links:** Only create links when visibility status is `visible`.
  Link endpoints, capacity, utilization, distance, elevation, and latency come
  from `computeNetwork`; presentation code only reads them. Inter-satellite
  links are off unless enabled in engine/scenario options.
- **State:** Components select narrow Zustand slices. Do not place derived
  physics or orbital formulas in stores or selectors that run formulas; call
  pure engine functions instead. Components may call pure propagation functions
  for rendering when the data is not in the throttled snapshot (for example,
  `Satellite` and `OrbitalPath` use the same `propagateOrbit` /
  `sampleCircularOrbitEci` as the engine).
- **Phase 7 scenario boundary:** Advanced scenario data lives in `lib/scenarios/advancedScenarios.ts`; schedule/dependency/observation helpers live in `lib/simulation/environment/scenarioRun.ts`; effect aggregation in `environment/effects.ts`; congestion indicators in `environment/orbitalCongestion.ts`. Apply effects only inside the existing engine power/network paths and event processor — never in components or stores. Scheduled events use simulated time and deterministic ids; dependencies that fail cause deterministic skips. User interventions must use existing store actions/engine events and remain distinguishable by `source: "user"` and `scenarioRun.userInterventionEventIds`. Objectives/results must reuse existing metrics and explicit criteria; never add arbitrary scores. Orbital congestion is an indicator only: always keep `collisionRiskModeled: false` and do not fabricate collision probability. Scenario UI reads engine state and evaluates objectives through pure functions; do not bake scenario-specific behavior into generic components beyond registry/flag-driven rendering. Preserve scenario registry baselines and saved configurations (build fresh definitions, never mutate scenario arrays). Congestion thresholds in the interface store are user overrides for indicators/3D only; scenario objectives use scenario-defined thresholds.
- **Phase 13 sustainability boundary:** Pure logic lives in `lib/sustainability/**` and `types/sustainability.ts` (no React/Next/Zustand/Three imports). Real catalog objects keep Phase 12 SGP4 positions and are never mutated; hypothetical satellites, seeded fragments, post-maneuver trajectories, and hypothetical scenarios use the elliptic two-body Kepler extension in `lib/simulation/space/twoBodyKepler.ts` (never a second SGP4). Classify real objects only from named source metadata or explicit user-import assumptions — never from orbital elements; leave unknown physical properties `null`. Conjunction screening is deterministic geometric screening only: radial broad-phase intervals with documented guard, capped pairs/samples, batch/progress/cancel support, local-minimum + golden-section refinement, identical times for both objects, and records with `operationalAssessment: false`, `uncertaintyAvailable: false`, `collisionProbability: null`, `calculationLabel: "geometric-conjunction-screening"`. Do not describe close approaches as collisions or add collision probability without covariance data. Maneuvers are isolated simplified impulsive RTN Δv or element adjustments with the original catalog record unchanged (`catalogModified: false`); propellant/coverage/budget assumptions stay labeled ASSUMED/CALCULATED and never auto-apply. Debris generation is seeded/deterministic, fragments stay isolated, cascade events trigger only from actual modeled encounters within documented bounds. Long-term sustainability is an annual mean-field accounting model labeled as scenario input, produces no composite score, and reports screening/collision metrics as null unless actual screening/cascade results are supplied. Live network/CelesTrak group status is never claimed without verification; preserve REAL DATA/CALCULATED/SIMULATED/ASSUMED distinctions everywhere.
- **Phase 14 autonomous systems boundary:** Pure agent logic lives in `lib/agents/**` and `types/agents.ts` (no React/Next/Zustand/Three imports). Agents observe actual `SimulationState`, communicate only over active modeled links with capacity/delay/revalidation handling, and execute only through `AgentCommandPort` using existing simulation events/operations controls. Do not duplicate satellite/station models, bypass the engine, invent telemetry, or claim agents represent real spacecraft autonomy or certified collision avoidance. Authorization is centralized; restricted actions always require approval and unsupported restricted actions never execute. Policy adaptation is bounded, deterministic, reversible, and never changes capabilities or approval rules; do not claim machine learning or neural-network training. Comparisons and Digital Twin experiments run in isolated engines and never modify the active simulation, catalog records, or saved designs. Human controls and overrides must be audited. Formula text is formatted with Unicode subscripts/superscripts and avoids underscores, parentheses, and brackets.
- **Phase 5 analysis boundary:** Keep all analytical/optimization logic in
  `lib/simulation/analysis/**` and `lib/simulation/optimization/**` (pure; no
  React/Next/Zustand/Three imports). Clone `InfrastructureConfiguration` before
  editing; evaluate hypothetical configurations with fresh isolated engines or
  isolated graph copies, never the active simulation runtime. Use existing
  visibility/network/event systems; do not create a second failure/physics
  implementation. Use explicit `null` for missing/zero-denominator metrics and
  never substitute zero for a missing component of the resilience score. Label
  optimizer output as best-found, never as a proven global optimum unless a
  mathematical guarantee exists. Run heavy optimization in the existing Web
  Worker with explicit evaluation/iteration limits and timeout handling.

## Design-system and interface conventions (Phase 6+)

- **Tokens first.** Use the semantic tokens in `app/globals.css`
  (`bg-abyss`, `bg-void`, `bg-panel`, `border-line`, `text-ink`, `text-ink-muted`,
  `text-ink-faint`, `text-accent`, `text-accent-strong`, `signal`, `warn`,
  `danger`) and shared primitives (`cf-panel`, `cf-panel-inset`, `cf-input`,
  `cf-btn`, `cf-btn-primary`, `cf-btn-danger`, `cf-badge*`, `cf-section-label`).
  Do not introduce near-duplicate hardcoded colors or spacing values.
- **Color is never the only signal.** Operational state must include text and,
  where useful, a symbol (`StatusBadge`, `LinkStatusBadge`). Keep failure,
  degradation, selection, and offline states distinguishable in grayscale.
- **One selection path.** Use `useInterfaceStore.selectEntity` with a
  discriminated `{ kind, id }` for satellites, ground stations, and links.
  3D markers, Manage/Network lists, and disruption targets all read/write that
  store key. Inspectors subscribe to the active simulation snapshot and render
  only relevant fields; avoid local duplicate selection state.
- **Phase 9 design boundary:** Design logic lives in `lib/simulation/design/**` and must stay independent of React/Three/Zustand. Reuse the existing satellite/ground-station builders and validators, circular orbital mechanics, `evaluateConfigurationAtTimes`, `computeNetwork`, resilience/coverage, disruption testing, Infrastructure Intelligence, and the Phase 5 candidate generator/action applicator; never build a parallel simulation or duplicate physics. `evaluateDesign` is deterministic for identical design + evaluation settings, must not mutate the input design or active simulation, and returns an invalid report without simulating when pre-evaluation validation fails. Costs are illustrative relative units; never silently adjust user configurations or claim global optimality. The optimizer returns a best-found proposal and must not overwrite the draft without explicit Accept; Accept must verify the baseline fingerprint. Design persistence uses `lib/storage/designStorage.ts` (`conflux.designs.v1`) separately from scenario storage and the active simulation. The 3D design preview owns its own clock/preview time and the draft only; layer toggles are presentation-only. Challenge criteria come from fixed definitions, not editable design fields.
- **Phase 11 operations boundary:** Pure operations logic lives in `lib/operations/**` and `types/operations.ts`; never import React, Three.js, Zustand, or Next.js there. Operations state is optional `SimulationState.operations` and executes only through typed simulation events on the existing `SpaceSimulationEngine`, `SimulationClock`, and `SimulationOrchestrator`. Never create a second simulation, duplicate physics/graph/failure validation, or bypass `computeNetwork`. Scheduled events are ordered by scheduled simulated time then id; every event is validated on schedule and revalidated live on execution and can execute at most once. Completion events are scheduler-generated only. Priority demand allocation is integrated in the network pass with `priority`/`proportional`/`throughput` policies; missing classes are zero and link demand comes from max endpoint profile. Repositioning is an explicit simplified maneuver (offline duration + fixed battery/budget cost + target circular orbit), not delta-v. Budget units are illustrative relative units; never silently clamp insufficient budget or mutate saved designs. Mission evaluation, challenge evaluation, warnings, and analytics must use real state/telemetry; never mark a mission or challenge complete from a click. Recommendations must be deterministic; test interventions only in isolated copies, label predicted vs measured/tested, and require explicit user action to apply. Preserve existing scenarios, saved designs, experiments, and Academy progress; keep `TUTORIAL_MISSIONS` at five missions/33 steps and add operations content through `ALL_TUTORIAL_MISSIONS`.
- **Phase 12 real-world boundary:** Pure real-world data, propagation, tracking, comparison, analytics, and Digital Twin logic lives in `lib/real-world/**` and `types/realWorld.ts`; never import React, Three.js, Zustand, or Next.js there. Source-specific parsing stays in adapters; the catalog API route is the only server-side data path and keeps optional Space-Track credentials server-only (never expose credentials in client code, URLs, logs, or metadata). SGP4 must use the maintained `satellite.js` implementation (not circular approximations) with explicit TEME/ECI/ECEF/geodetic/scene transformations and documented limits (>7 days warning, >30 days refused). Public orbital data never implies operational status, capacity, power, or actual links; never fabricate those values. Keep REAL DATA, CALCULATED, SIMULATED, and ASSUMED labels visible and preserve source provenance with every record. Cached/bundled data must never be presented as live. Digital Twin Mode must run only through the existing `SpaceSimulationEngine`/`SimulationClock`/`SimulationOrchestrator` in an isolated manager using an explicitly labeled equivalent circular orbit and ASSUMED parameters; it must not modify the catalog, source records, saved designs, default simulation, or scenarios. Preserve existing scenarios, custom/saved designs, Operations Control, and tests.
- **Phase 8 intelligence boundary:** Pure analysis lives in
  `lib/simulation/intelligence/` and `types/intelligence.ts`; never import React,
  Three.js, Zustand, or Next.js there. Reuse existing graph/network/resilience/
  coverage functions via `hypothetical.ts` (cloned drafts, current-time
  propagation, `computeNetwork`, `calculateResilienceAssessmentAt`) — do not
  create a second simulation engine or mutate active/saved states. Document any
  composite formula, normalization, weight, or severity threshold in code/report
  and `docs/SIMULATION_MODELS.md`. Emit vulnerability findings only from actual
  measured evidence and documented thresholds. Stress batches must keep visible
  limits, requested/tested/not-applicable/skipped counts, progress, cancellation,
  and deterministic ordering. Failure-propagation stages may appear only when
  calculations support them; disconnection/unserved demand are not secondary node
  failures. Recommendations must be deterministic; claim improvements only when
  tested in an isolated copy, and label untested suggestions clearly. No
  generative AI. Keep 3D overlay work off unless an intelligence layer is enabled,
  use the shared cache/throttled hook, and keep layer toggles presentation-only.
- **Mode-based navigation.** `workspaceMode` plus store tabs (`inspectorTab`,
  `analyticsStore.activeTab`) are the single source of truth for which workspace
  section is active. Do not add duplicate pages purely to create a mode. Update
  `workspaceMode` when a navigation or editor tab changes.
- **Layers are presentation only.** Add layer ids/metadata/defaults to
  `types/interface.ts`, store toggles/preferences in `interfaceStore` (saved at
  `conflux:layer-preferences:v1`), and make 3D components read the flag for
  drawing only. Layer toggles must not touch `simulationStore`, engine state, or
  analytics results.
- **Engine-backed CRUD.** Infrastructure add/edit/remove goes through typed
  engine events and validated pure builders (`lib/simulation/space/satellites.ts`,
  `groundStations.ts`); components and stores never mutate arrays directly or
  duplicate validation. Accepted edits rebuild the network in the engine.
- **Feedback and confirmations.** Use `feedbackStore.notify` / `ToastRegion` for
  concise success, warning, error, and info messages; keep the queue short (max
  4). Use `ConfirmDialog` only for destructive or consequential actions (reset,
  remove, discarding a working scenario). Do not add placeholder controls; if a
  feature is not implemented, say so in the UI. Timeline seeking is implemented
  in `SimulationTimeline` via `simulationStore.seekTo`; `ScenarioTimeline` stays read-only.
- **Guided experiments reuse scenarios.** Tracks live in
  `lib/scenarios/guidedExperiments.ts` and reference registry scenario ids. Do not
  copy scenario implementations. Progress helpers must derive only from actual
  engine state/history and stay deterministic; reset clears it. Catalog copy
  should present initial metrics from the real engine.
- **Working scenario isolation.** Apply optimizer/design configurations only via
  `loadWorkingScenario`; never overwrite a registry baseline. Reset restores the
  working starting configuration; leaving a working scenario is confirmed and
  discards the in-memory copy.
- **Progressive disclosure.** Follow `docs/UX_AUDIT.md`. Default views show essential task information only; selection or opening a panel reveals contextual details; advanced parameters, calculations, and long explanations go behind `Collapsible` (or Basic/Advanced controls). Do not add technical paragraphs to default views when an expandable section or `ExplanationButton` can hold them. Keep primary actions visible and actionable without expanding advanced sections.
- **Accessibility and responsiveness.** Use native labelled controls and
  `aria-label`/`aria-pressed`/`aria-expanded` as appropriate, keep visible
  `:focus-visible` styling, preserve reduced-motion support, and make touch
  targets usable. Below `lg`, the sidebar is a drawer and the context panel body
  is collapsible from its header (it auto-opens on selection); keep mobile layouts
  free of horizontal overflow and keep essential controls out of hover-only
  paths. Complex analytics must remain scrollable and usable on small screens.
- **Performance.** Keep clock reads inside R3F `useFrame`; use narrow Zustand
  selectors; lazy-load heavy analytics panels; run optimization in the existing
  worker and surface progress; do not add main-thread heavy work to components.

## Simulation assumptions (current)

- Earth is a **sphere** of mean radius 6,371,000 m. WGS84 flattening is not
  modeled yet.
- Earth rotation uses the **IAU 1982 linear GMST formula** with UT1 ≈ UTC and
  ignores precession, nutation, polar motion, and leap seconds.
- The 3D scene is the **ECI frame mapped to Three.js Y-up**; 1 scene unit =
  6,371 km. The Earth mesh rotates about scene +Y by GMST(simulated UTC).
- **Phase 13 orbital objects:** real catalog objects propagate with Phase 12
  SGP4 (TEME treated as CONFLUX ECI without J2000/GCRF rotation); hypothetical
  objects, generated fragments, and post-maneuver orbits use elliptic two-body
  Kepler propagation (`lib/simulation/space/twoBodyKepler.ts`). See
  `docs/SPACE_SUSTAINABILITY.md` and `docs/SIMULATION_MODELS.md` §4.10 for
  conjunction, maneuver, debris, and long-term model assumptions.
- **Phase 14 agents:** deterministic simulated agents run on simulated-time
  intervals and observe the same `SimulationState`. They use no generative AI,
  trained machine learning, covariance-based collision assessment, or real
  spacecraft telemetry. Communication uses BFS routing over active modeled links
  with reserved capacity, hop delay, duplicate rejection, and delivery-time
  revalidation. Default decision interval is 5 s, action cooldown 20 s, and
  message hop delay 2 s. See `docs/AUTONOMOUS_SYSTEMS.md` and
  `docs/SIMULATION_MODELS.md` §4.11.
- **Orbital model (Phase 2):** circular two-body orbits only
  (`eccentricity === 0`); analytic ECI position and velocity from Keplerian
  elements with μ = 3.986004418 × 10¹⁴ m³/s². Elliptical orbits throw
  `RangeError` until a Kepler solver is added. No drag, J2, third-body effects,
  radiation pressure, or maneuvers.
- **Engine and orchestration:** `SpaceSimulationEngine` recomputes kinematics on
  every fixed step from orbital elements and simulation time;
  `SimulationOrchestrator` runs one engine step per clock step and throttles
  snapshots. Supported events: `SATELLITE_DISABLED`, `SATELLITE_ENABLED`,
  `ORBIT_MODIFIED`, `GROUND_STATION_DISABLED`, `GROUND_STATION_ENABLED`,
  `GROUND_STATION_ADDED`, `GROUND_STATION_MODIFIED`,
  `GROUND_STATION_REMOVED`, `SATELLITE_ADDED`, `SATELLITE_MODIFIED`,
  `SATELLITE_REMOVED`, `COMMUNICATION_FAILURE`, `COMMUNICATION_RESTORED`,
  `POWER_DEPLETED`, `POWER_RESTORED`, `SATELLITE_POWER_CHANGED`,
  `DEMAND_CHANGED`, `SPACE_WEATHER_STARTED`, `SPACE_WEATHER_ENDED`,
  `COMMUNICATION_INTERFERENCE_STARTED`, `COMMUNICATION_INTERFERENCE_ENDED`,
  `DEMAND_SURGE_STARTED`, `DEMAND_SURGE_ENDED`, and `SCENARIO_COMPLETED`.
  Duplicate ids and invalid events are rejected without committing state.
- **Ground stations:** spherical geodetic latitude/longitude/elevation converted
  through the shared geodetic → ECEF → ECI chain with GMST Earth rotation.
  Bounds: latitude ±90°, longitude wrapped, elevation −1,000 to 10,000 m, minimum
  elevation 0–90°, range 1–200,000 km, capacity up to 1,000,000 Mbps. Scenarios:
  The Global Ground Network has six simulated stations (Boulder, Atacama,
  Svalbard, Nairobi, Tokyo, Alice Springs) with 10° minimum elevation, 2,600 km
  range, and 800 Mbps capacity each.
- **Visibility and obstruction:** satellite-ground visibility checks operational
  status, geodetic ECI station position and local radial up, elevation ≥ 0,
  elevation ≥ station minimum, line-of-sight segment versus spherical Earth,
  closest approach < R − 1 mm blocks, and distance ≤ the smaller of station
  range and satellite range. Inter-satellite links use the same ECI positions
  and segment test with distance ≤ the smaller of the two satellite ranges.
  Tangency is clear.
- **Dynamic network:** at each scheduled rebuild (default every 1 s of simulated
  time) and immediately after accepted events, all satellite-ground pairs and
  (when enabled) all satellite-satellite pairs are evaluated, links are rebuilt
  from scratch, and station `visibleSatelliteIds` / `activeLinkIds`, graph
  metrics, and components are recomputed. Manually failed link ids in
  `failedLinkIds` produce `failed` link records with valid geometry, are excluded
  from graph edges/allocations, and persist across visibility rebuilds until
  `COMMUNICATION_RESTORED`. Restoration respects current geometry and endpoint
  availability.
- **Capacity and demand:** link capacity = smaller endpoint capacity. Default
  offered demand is 120 Mbps satellite-ground / 30 Mbps inter-satellite; explicit
  node demand overrides (`demandByNodeKey`, Mbps) make an active link offer
  largest explicit endpoint demand, with explicit 0 respected. Allocation runs locally
  on each active link in deterministic link-id order, capped by link and remaining
  node capacity. Unserved demand, overloaded link/node counts, remaining
  capacity, and utilization are computed. Overload never auto-fails endpoints.
  Latency is one-way speed-of-light propagation. These are simplified model
  values, not measured bandwidth or routing.
- **Power:** each satellite has capacity/current Wh, consumption/generation W,
  and an operational threshold. Available satellites change energy by
  `ΔE = net power rate × dt ÷ 3,600`, clamped between 0 and capacity; offline
  satellites do not drain/generate. Strictly below threshold triggers automatic
  `POWER_DEPLETED` (offline, 0 Wh). Manual power changes below/above threshold
  queue depletion/restoration. Defaults: 240 W consumption, 150 W generation,
  500 Wh threshold; demo satellites have 5,000 Wh capacity.
- **Cascading and history:** each accepted event is applied, the network is
  rebuilt, consequences are derived from before/after graph snapshots, and only
  legitimate automatic follow-ups are queued; power depletion is the only
  automatic secondary failure. The loop stops at an empty queue or
  `MAX_CASCADE_ITERATIONS = 16`. History stores source, direct effects,
  explained consequences with `causeEventId`, affected keys, and
  `causedByEventId`. Disconnected nodes remain operational; they are indirect
  consequences, not failed infrastructure. Baseline metrics are captured only
  at initialize/reset.
- **Network metrics:** totals/operational counts, active links by type, failed
  links, connected components, isolated nodes, ground-unreachable satellites,
  ground-reachable satellites, reachable operational stations, average geometric
  visibility, density, average degree, largest component size, average link
  utilization, available link capacity, allocated demand, unserved demand, and
  overloaded link/node counts.
- **Demonstration constellation:** 12 satellites in 3 circular planes of 4.
  Plane 1: 1,200 km, 53°, RAAN 15°, communication; Plane 2: 700 km, 98°, RAAN
  75°, earth observation; Plane 3: 1,800 km, 28.5°, RAAN 135°, weather. Seeded
  by default with `DEMONSTRATION_SEED = 20260101`. Labeled as a demonstration,
  not one of the predefined experiments.
- **Scenarios:** default is **Global Ground Network — Expanded**
  (`global-ground-network-expanded`): the same 12-satellite constellation + 6
  stations with an 8,500 km satellite communication range, so 15 links are
  active at launch. **The Global Ground Network** (`global-ground-network`) is
  unchanged (5,000 km range, 3 links at launch) and remains the base for
  experiments and challenges; inter-satellite links enabled, 1 s rebuild interval. `Demonstration Constellation` remains selectable with no
  stations and inter-satellite links off. Registered Phase 4 experiments:
  A — The Missing Satellite, B — The Ground Network Blackout, C — The Capacity
  Crisis (400 Mbps station capacity; 200 Mbps initial demand on initially linked
  satellites `demo-sat-05/07/10/12`). Experiment metadata (objective, completion
  criteria, concepts) comes from `ScenarioDefinition`, not hardcoded UI.
- **Orbit configuration:** the selected satellite's altitude (160–100,000 km),
  inclination (0–180°), RAAN, and mean anomaly at epoch can be edited in the
  inspector. The pure builder validates and converts to SI; accepted edits
  dispatch one `ORBIT_MODIFIED` event. Reset restores the scenario orbits.
- **Operations (Phase 11):** operations layout is optional on `SimulationState.operations`; scheduler runs on simulated time with deterministic ordering, live revalidation and single execution. Demand priorities are `emergency`, `critical-infrastructure`, `navigation-timing`, `scientific`, `general`; allocation policies are `priority`, `proportional`, `throughput`. Defaults: 24 h duration, 2,000 budget units, 300 s telemetry, max two concurrent maintenance windows, 20 units per started maintenance hour (minimum 1), 0.5 units per Mbps upgrade (minimum 1), 60 units per repositioning, power warnings at 6 h/1 h, utilization warnings 0.8/0.95, budget warning at 80% spent, maintenance lookahead 6 h. Repositioning and maintenance are simplified; there are no queues/routing or delta-v; sandbox scenarios with no demand profiles seed 300 Mbps general demand per ground station. See `docs/OPERATIONS.md`.
- **Real-World Space (Phase 12):** CelesTrak GP/OMM is the default live adapter; Space-Track is optional with server-only credentials; the bundled snapshot (20 real objects, fixed retrieval `2026-12-24T20:05:24.000Z`) and local TLE imports are labeled as not live. Cache TTL is 2 h (server memory per source and browser localStorage); failures prefer stale browser cache then the labeled bundled snapshot. Freshness: current ≤2 h, aging ≤72 h, stale >72 h; propagation warns after 7 days and is refused after 30 days. SGP4 is `satellite.js` 6.0.2 on TEME; TEME is treated as CONFLUX ECI without J2000/GCRF rotation, ECEF uses existing GMST and spherical Earth (6,371 km). Pass prediction is geometric, samples 30 s by default, refines rise/set with bisection and max elevation with golden section, and defaults to 10° minimum elevation. Comparison coverage is a single-time geometric fraction (30° grid, ≥10°), not capacity/availability. Digital Twin uses equivalent circular orbits (eccentricity 0, mean anomaly advanced to Twin epoch) in the existing engine with ASSUMED defaults (500 Mbps, 3,000 km range, 400 Wh, 120 W draw, 180 W generation, 60 Wh threshold, stations 800 Mbps/3,000 km/10°) and is isolated from catalog/designs/scenarios/default simulation. See `docs/REAL_WORLD_SPACE.md`.
- **Display conventions:** off-nominal displays are presentation only (marker
  colours by satellite category and station/link colours, orbit-ring colours by
  plane, diamond station markers, selection halos, dimmed offline objects,
  red failed links, toggleable orange latest-event affected highlighting, amber
  degraded nodes, legends, link tube radius). Phase 7 adds optional layers and
  state visuals: environmental effects layer, disconnected components layer,
  degraded coverage areas layer, congested orbital regions layer, recovery
  highlights, degraded/temporary/overloaded link styling, and active-effect
  rings derived from engine state. Satellite/station positions, orbit rings,
  link endpoints, failure states, congestion and coverage are calculated by pure
  models.
- **Simulated epoch:** 2026-01-01T00:00:00Z is t = 0. The clock uses a fixed 1 s
  default step, a 60× default rate, delta clamping (0.25 s), and a per-update
  step cap with backlog retention.
- **Illustrative, not simulated:** sun direction for scene lighting, star field,
  Earth textures and atmosphere shader.
- **Phase 6 interface (implemented):** seven workspace modes (including Phase 8
  Infrastructure Intelligence and Phase 9 Design Lab), nineteen presentation-only visualization layers
  with saved preferences (five Phase 8 analytical layers, all default off),
  selection/inspector store path,
  engine-backed satellite CRUD events, in-memory working scenario for optimizer
  results, thirteen guided tracks over eleven registered scenarios, live A–C progress,
  onboarding, toasts, confirmations, collapsible mobile/tablet context panel,
  keyboard/focus/reduced-motion support, lazy analytics panels, and worker
  progress. Timeline scrubbing replays the current scenario and recorded user
  events to a fixed step; `ScenarioTimeline` stays read-only.
- **Phase 5 analytics (implemented):** separate resilience dimensions
  (availability, connectivity, capacity/demand, geographic coverage), composite
  score `R = 100 × Σ wᵢxᵢ`, where xᵢ are availability, connectivity, coverage,
  and demand served, with 0.25 neutral defaults and explicit missing-metric
  handling, separate baseline-relative performance
  `P = served demand after ÷ baseline served demand` with zero-baseline
  handling, geographic coverage
  sample grids (default 15°, explicit minimum elevation, spherical LOS) for
  global/regions/custom areas, Tarjan articulation points and non-mutating
  hypothetical node removal, deterministic greedy optimization under simulated
  budget/constraints (best-found, not global proof) in a Web Worker, disruption
  tests via existing typed events, shared-condition scenario comparison,
  multi-time sampled metrics/outage intervals, and Experiment D. Known limits:
  sampled coverage grid, local link allocation without routing, heuristic
  optimizer, piecewise-constant outage durations, relative simulated costs.
- **Phase 7/8 advanced scenarios (implemented):** five multi-stage scenarios
  (The Solar Storm, The Global Communications Crisis, The Congested Orbit, The
  Compound Failure, and the Phase 8 Hidden Bottleneck) with simulated-time scheduling, dependencies, deterministic
  events, environmental effects (simplified space weather, communication
  interference with temporary outage, demand surge), configurable orbital
  populations, congestion indicators and user thresholds, objective evaluation
  with plain-language criteria,   completion results summaries, user interventions
  tracked as user events, phase comparison caveats, equivalent-condition
  comparison reuse, scenario timeline (event history, no scrubber), and four
  optional presentation layers. Completion pauses/freezes at the boundary so
  results stay stable; interventions still apply at that time. Details and
  assumptions: `docs/SCENARIOS.md`.
- **Phase 9 engineering design laboratory (implemented):** five-stage `/design` workspace with custom satellite/ground-station builder, circular orbit editor and presets, interactive globe/map placement, objectives/target regions/balanced weights, illustrative relative budgets/costs, constraints, selected disruption testing, isolated deterministic evaluation with workers/progress/cancel, Infrastructure Intelligence reuse, structured reports, saved-report comparison with condition-equivalence warnings, heuristic best-found optimizer proposals with explicit Accept/Reject, four calibrated engineering challenges with criteria and debriefs, browser persistence of designs and reports, a separate 3D design preview with existing/added/modified/proposed classification and actual links/coverage, and Academy design concepts.
- **Phase 11 operations control (implemented):** `/operations` simulated-time operations workspace with deterministic scheduler, satellite/station/maintenance/capacity/demand/power/repositioning/upgrade/space-weather events and generated completions, priority/proportional/throughput allocation, five mission templates with telemetry evaluation, deterministic warnings/recommendations and isolated tested interventions (explicit apply only), six transparent budget categories, maintenance previews/alternatives, telemetry analytics, four guided challenges with calibrated criteria/debriefs, a six-step operations tutorial, experiment-catalog challenge entry, Design Lab operate-saved-design handoff, and operations concepts/help. Known simplifications: repositioning is not delta-v, maintenance is a timed offline window, no demand queues/routing, and power/space-weather behavior inherits the simplified models.
- **Phase 8 infrastructure intelligence (implemented):** pure dependency analysis
  (typed direct/operational/alternative/shared-bottleneck/geographic edges),
  critical infrastructure (degree, Brandes betweenness, articulation/bridges,
  dependents, service importance, removal consequences; documented composite
  formulas), rule-based vulnerability assessment with severity rationale and
  evidence, isolated stress testing (single/multiple/regional/percentage/
  capacity/demand; batch limits/progress/cancel; no mutation), failure
  propagation stages (direct, disconnection, capacity shift, coverage, genuine
  secondary failure only), topology analysis with deterministic optional SVG
  graph, and deterministic recommendations tested in isolated copies or labeled
  untested. Infrastructure Intelligence workspace at `/intelligence`; five new
  default-off 3D layers; Hidden Bottleneck scenario + guided track; Academy
  concepts; combined report cache (max 4) and 750 ms trailing-throttled hook.
  Findings are snapshot model results, not real-world predictions; stress tests
  are single-instant and do not model future orbital motion or time-dependent
  cascades. Details: `docs/SIMULATION_MODELS.md` §4.6, `docs/ARCHITECTURE.md`
  §6.4, `docs/SCENARIOS.md`.
- **Not implemented yet:** elliptical orbits; branching/persisted replay checkpoints
  beyond live timeline scrubbing; automatic in-run recovery policies beyond scenario effect expiry; separate
  multi-stage recovery-process states; capacity-aware routing/flow and
  congestion dynamics; overload-triggered secondary failures; eclipse/power
  subsystem; persistence of custom designs, optimizer results, and working
  scenarios through `scenarioStorage` (they are in-memory only across client
  navigation); collision probability / conjunction assessment (orbital
  congestion indicators are explicitly not collision risk); physical
  space-weather propagation or RF interference modeling; instanced marker
  rendering for very large constellations. Do not render or claim these until
  the corresponding model exists.

Full detail: `docs/SIMULATION_MODELS.md`.

## CONFLUX Academy (Phase 6 extension)

CONFLUX Academy is an integrated tutorial/onboarding/guidance layer over the real
application. It does not add simulation physics, does not use an AI chatbot, and
does not contain fake demonstrations or disconnected static lesson pages.

### Architecture

```text
lib/tutorial/ (pure TS: no React/Zustand/engine imports)
  tutorialMissions.ts      five typed missions and 33 steps
  tutorialEngine.ts        pure condition evaluation + progress transitions
  observation.ts           pure live-state projection shared with tests
  explanationRegistry.ts   concepts + interface/entity explanations + search
  tutorialStorage.ts       StorageAdapter-backed versioned envelope
        ▲
store/tutorialStore.ts     progress, session interaction recorder, persistence
store/interfaceStore.ts    explanation dialog + help panel presentation state
        ▲
components/tutorial/
  TutorialProvider.tsx     subscribes to simulation/interface/analytics stores,
                           builds throttled observations (microtask), records
                           clicks on [data-tutorial-action] / [data-tutorial-param]
  TutorialOverlay.tsx       spotlight target measurement, compact instruction card,
                           validated Continue, Skip (optional only), pause/exit pill,
                           mission-complete actions
  AcademyCatalog.tsx       mission catalog, progress, replay/resume/reset
  useAcademyLauncher.ts    loads linked registered scenarios, sets entry view,
                           starts/replays/resumes/resumes safely
components/education/
  ExplanationButton.tsx    reusable concept access point; records opened concept
  ExplanationDialog.tsx    shared compact four-section concept dialog
  WhatAmILookingAt.tsx     persistent inspect/search help panel
components/onboarding/OnboardingDialog.tsx
                           non-modal three-path welcome card
app/academy/page.tsx       Academy route
```

- Tutorial state is separate from simulation state and saved scenarios. The
  tutorial store never calls simulation or scenario mutation actions. The only
  writes to simulation state come from the learner using real controls or from
  `useAcademyLauncher` loading a registered scenario for a mission.
- `TutorialProvider` is rendered once in `AppShell`. It observes live state and
  skips observation work when no step is active or the current step is already
  validated. It records direct UI interactions via data attributes on real
  controls; it never fakes state changes.
- `data-tutorial-id` marks step targets, `data-tutorial-action` marks one-shot
  real actions (review-event, run-comparison), `data-tutorial-param` marks
  parameter controls (time-rate, layer-visibility), and `data-explain-id` marks
  contextual explanation access points and inspectable panels.
- The overlay is a compact fixed card with a pointer-events-none spotlight
  shadow; the application remains usable underneath. Pause hides the overlay into
  a resume pill without clearing progress. Exit hides it and saves position.

### Mission definitions and scenario reuse

| Mission | Focus | Linked real scenario | Entry |
| --- | --- | --- | --- |
| 1 | Understanding the Space Environment | Working scenario or Global Ground Network | `/simulation` |
| 2 | Building the Network | The Global Ground Network (`if-no-ground-stations`) | `/simulation` |
| 3 | Causing a Disruption | Experiment A — The Missing Satellite (`always`) | `/simulation` |
| 4 | Measuring Resilience | The Missing Satellite (`unless-user-disruption`, preserves an existing learner disruption) | `/simulation` → Analysis |
| 5 | Engineering a Better System | Experiment D — Design a Resilient Constellation (`always`) | `/analytics` → Optimization |
| 6 | Operations Control Essentials | The Global Ground Network (`always`, scenario loaded with operations policy; six steps: inspect status, create mission, schedule event, advance time, respond to warning, evaluate mission) | `/operations` |

Scenarios are referenced by registry id only; the tutorial never copies scenario
data or engine logic. The Academy catalog labels each mission as an "Academy
mission" with its linked registered scenario, while `/experiments` and the
catalog both state that normal Experiments are open-ended, not tutorials.
`TUTORIAL_MISSIONS` remains the original five missions/33 steps for existing
tests and persistence; `ALL_TUTORIAL_MISSIONS` adds the sixth six-step
operations mission. The operations tutorial records actions only after real
successful UI/store operations and target selectors use `data-tutorial-id`
(`operations-viewport`, `operations-tab-*`, `operations-time-controls`, and
`data-tutorial-action` targets for create-mission, schedule-event, advance-time,
respond-warning, evaluate-mission).

### Step-completion validation

- Every step has a unique `id`, `missionId`, `title`, `instruction`, optional
  `detail`, target selector list, typed `completion` condition, optional
  `simulationRequirement`, optional `next` rules, `hint`, `completionMessage`, and
  `allowSkip` (core interaction steps set `false`).
- `evaluateCondition(condition, observation, session)` supports: `action`,
  `viewport` (rotate/zoom), `selection` (node kind, link type, active-link
  requirement), `panel` (route/workspace/inspector/analytics tab), `parameter-change`,
  `disruption` (real user engine event, optional affected-link requirement),
  `metric` (threshold, zero/nonzero, or baseline-relative comparison),
  `optimization` (real optimizer result present/status), `event-reviewed`
  (actual event row action plus eligible user event), `explanation-opened`,
  and `all`/`any` composition. `resolveNextStepId` supports optional conditional
  branching. `normalizeTutorialProgress` validates loaded data.
- `TutorialProvider` builds a `TutorialObservation` from the real stores and the
  active route. `evaluateStepCompletion` runs only when that observation changes
  or an interaction is recorded. Clicking **Continue** does nothing unless
  `progress.stepComplete` is already true; Skip only advances optional steps and
  records `skippedStepIds`.
- Mission completion sets `activeStepId: null`, adds the mission id to
  `completedMissionIds`, and shows the completion card. Replay clears only that
  mission's completion and skipped steps, keeping other missions' progress.

### Persistence

- Key: `conflux:tutorial-progress:v1`, a versioned JSON envelope
  (`{ version: 1, progress }`) stored through the existing `StorageAdapter`
  (`createDefaultStorageAdapter`). Corrupt, foreign, or wrong-version data loads
  as no progress; unknown mission/step ids and duplicate ids are filtered or
  rejected by normalization.
- Persisted fields: active mission/step, `stepComplete`, completed mission ids,
  skipped step ids, overlay visibility, pause state, and `started`.
- Persistence is independent of `conflux.scenarios.v1`, working scenarios,
  layer preferences, and onboarding dismissal. `resetProgress` removes only the
  tutorial key and resets tutorial state; it never modifies simulation or saved
  scenarios. Tests verify this isolation explicitly.

### Explanation registry and "What am I looking at?"

- All educational copy lives in `lib/tutorial/explanationRegistry.ts`:
  `EXPLANATIONS` (required concepts: orbital altitude/inclination/period,
  ground stations, line of sight, communication links, network connectivity,
  connected components, redundancy, bottlenecks, communication capacity,
  coverage, infrastructure availability, resilience, optimization, plus cascading
  failures and baseline-relative performance) and `INTERFACE_EXPLANATIONS`
  (viewport, controls, timeline, layers, context panel/tabs, inspectors,
  network/disruption/history/analysis panels, analytics cards, optimizer/design/
  compare/time-series panels, navigation, header clock, catalog, onboarding,
  tutorial card, entity templates, help control).
- Each concept has plain-language definition, why it matters, how it appears in
  CONFLUX, a practical example, and related ids. Each interface entry has what
  it is, what it does, why it matters, how it affects the simulation, technical
  terminology, and related concepts.
- `ExplanationButton` (chips or compact icons) is placed in relevant inspectors,
  controls, analytics cards, experiment/academy views, and tutorial cards. It
  opens `ExplanationDialog` and calls `recordExplanationOpened`.
- `WhatAmILookingAt` is always reachable from the header help control
  (`aria-pressed`), shows selected satellite/station/link live details and
  registry explanations, supports search over both registries, and offers an
  inspect mode that reads the nearest `data-explain-id` on pointerover/click.
  Clicking still works normally; Escape exits inspect mode or closes the panel.
  Inspect-mode highlight styling is in `app/globals.css` under
  `body[data-help-inspect="true"]`.

### Adding a future mission

1. Add the mission id to `TutorialMissionId` in `types/tutorial.ts` if it is new.
2. Append a `TutorialMission` in `lib/tutorial/tutorialMissions.ts` with an
   `order`, entry route/view, optional registered `entry.scenario` and
   `linkedScenarioId`, concepts, and typed steps.
3. For each step, add a unique id, short instruction, optional explanation ids,
   target selectors that exist on real elements (`data-tutorial-id` or
   `data-explain-id`), and a `completion` condition. Prefer real state
   conditions (`panel`, `selection`, `disruption`, `optimization`, `metric`)
   over action flags; use `allowSkip: false` for core interactions.
4. If a new condition or target interaction is needed, add it to the typed
   union in `types/tutorial.ts`, evaluate it in `tutorialEngine.ts`, and record
   it in `tutorialStore.ts` / `TutorialProvider.tsx` from the real control. Add
   any new explanation text to `explanationRegistry.ts` only.
5. Add or update tests in `tests/tutorialEngine.test.ts`,
   `tests/tutorialPersistence.test.ts`, `tests/tutorialWorkflow.test.ts`, and
   `tests/tutorialComponents.test.tsx`; update `AGENTS.md` and docs.

## Commands

```bash
npm install          # install dependencies
npm run dev          # start dev server at http://localhost:3000
npm run build        # production build
npm run start        # serve the production build
npm run lint         # ESLint (Next core-web-vitals + TypeScript)
npm run typecheck    # tsc --noEmit
npm test             # Vitest run (single pass)
npm run test:watch   # Vitest watch mode
```

Run this check set before finishing any change:
`npm run typecheck && npm run lint && npm test && npm run build`. Current test
suite: **60 files, 578 tests**.
The app requires no backend, authentication, or external API keys. Node.js 24.15
or later is recommended (Vitest 5 / jsdom 31 requirement).

## Rules for future AI coding agents

1. Inspect existing code and docs first. Do not overwrite working work.
2. Follow the phase order in `docs/DEVELOPMENT_ROADMAP.md`. Do not jump ahead to
   visual features while the underlying engine is missing. Phases 1–16 are
   complete; the next implementation priorities are measured browser/mobile
   rendering profiling, optional compressed texture pipeline, terrain-aware
   mask-angle service if required, and broader accessibility/device checks.
3. For every new model, add: pure functions in `lib/simulation/**`, unit tests in
   `tests/`, documentation in `docs/SIMULATION_MODELS.md`, and an entry in
   `docs/DECISIONS.md` when a significant choice is made.
4. Add new dependencies only when the project needs them. No backend, auth, or
   paid APIs unless a requirement genuinely demands it. Do not add AI features.
5. Never fabricate simulation results, seeded numbers, or fake objects. If a
   feature is not ready, show an honest status (as the Scenario Lab and Analytics
   pages do).
6. Keep `docs/`, `README.md`, and this file synchronized with the implementation.
7. Verify with the smallest relevant checks; when a check fails, fix the cause.
   Never weaken tests or suppress lint/type errors to make a check pass.
8. Keep React components free of physics/math. Use the engine's exported
   functions and stores' actions.
9. Preserve determinism: fixed-step updates, explicit seeds, deterministic event
   ids/times, no wall-clock reads in simulation code.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

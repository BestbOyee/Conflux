# CONFLUX

**Understand the systems that shape our world.**

CONFLUX is an interactive complex-systems simulation platform for students. It
lets learners explore interconnected real-world infrastructure, change system
parameters, introduce disruptions, and observe how the consequences propagate
through a network. The first simulation environment is **Space Infrastructure**:
Earth, satellites, orbital planes, ground stations, communication links,
failures, coverage, and resilience.

The platform is built as a real simulation application, not an animated mockup.
Every value shown to a user must come from a documented computational model.

## Current status — Phase 16 (High-Fidelity Earth Rendering, Geographic Detail, and Advanced Planetary Visualization)

Phases 1–9 are complete: architecture/clock/Earth view, orbital mechanics,
ground stations/visibility/dynamic network, typed disruptions/cascades with
Experiments A–C, resilience/bottleneck/optimization/experiment D analytics, a
cohesive responsive workspace with guided experiments/onboarding/progressive
disclosure, CONFLUX Academy, four multi-stage advanced scenarios, the
Infrastructure Intelligence analytical layer, and the Engineering Design
Laboratory at `/design`.

Phase 11 added **Operations Control** at `/operations`: a simulated-time
operations workspace that reuses the existing engine, clock, orchestrator,
network graph, failure validation, scenarios, 3D viewport and storage, with a
deterministic operations event scheduler, priority traffic allocation, five
mission templates, rule-based warnings and isolated intervention tests,
maintenance planning, analytics, four guided challenges, a six-step tutorial,
and "Operate saved design" from the Design Lab. See
[`docs/OPERATIONS.md`](docs/OPERATIONS.md).

Phase 12 adds **Real-World Space** at `/real-world`: a working data pipeline for
public satellite orbital data using CelesTrak GP/OMM (optional server-side
Space-Track; a clearly labeled bundled offline snapshot; local TLE import),
strict validation and deduplication, provenance and freshness labels, SGP4
propagation via `satellite.js`, explicit TEME/ECI/ECEF/geodetic/scene
transformations, a searchable/filterable catalog with 3D tracking and camera
follow, observer look angles and refined approximate pass prediction with chart
and sky-path views, orbital analytics from actual loaded records, side-by-side
comparison with saved designs and custom configurations, an isolated Digital
Twin simulation built on the existing engine with clearly labeled hypothetical
assumptions, four guided experiments, and a six-step first-time introduction.
Live external network retrieval could not be verified in the development
environment; adapters are tested with injected responses and the workspace
falls back to labeled cached data or the labeled bundled snapshot. See
[`docs/REAL_WORLD_SPACE.md`](docs/REAL_WORLD_SPACE.md),
`docs/SIMULATION_MODELS.md` §4.9, `docs/ARCHITECTURE.md` §6.7, and
`docs/DEVELOPMENT_ROADMAP.md`.

Phase 13 adds **Space Sustainability** at `/sustainability`: an interactive 3D
orbital-environment workspace with five sections — Orbital Environment,
Conjunctions, Avoidance Laboratory, Sustainability, and Experiments. It extends
the Phase 12 catalog with active/inactive satellites, rocket bodies, cataloged
debris, and other objects (classification only from named sources, never
inferred from elements), adds documented regions and object-count density
analysis, deterministic geometric conjunction screening with SGP4 reuse and a
two-body Kepler extension for hypotheticals/fragments, a detailed conjunction
inspector with propagated separation-over-time and three explanation levels, an
isolated Collision Avoidance Laboratory with impulsive RTN Δv and element
adjustment maneuvers, seeded hypothetical debris and bounded collision-only
cascades, a transparent annual sustainability accounting model with policies
A–D, the **Clean Up Earth's Orbit** challenge, four guided experiments, and
integration with Real-World Space, Digital Twin, Operations Control, Design Lab,
Infrastructure Intelligence, Analytics, and Academy. Public GP data lacks
covariance, so results are explicitly geometric screening, never collision
probability or operational assessment. See
[`docs/SPACE_SUSTAINABILITY.md`](docs/SPACE_SUSTAINABILITY.md).

Phase 14 adds **Autonomous Systems** at `/autonomy`: six deterministic agent
types with an observation, state-estimation, candidate-action, policy-selection,
authorization, execution, and evaluation cycle; rule-based, priority-based,
utility-based, and cooperative policies; typed messages routed over active
modeled links with capacity, delay, disconnect, duplicate, and revalidation
handling; capability-checked dependency-aware tasks; deterministic conflict
resolution with exclusive target reservations; four bounded autonomy levels with
centralized approvals, pause/disable/override controls, and audit history;
bounded reversible policy adaptation that is explicitly not machine learning;
isolated identical-condition policy/strategy comparisons; four guided
experiments and an eight-step tutorial; and integrations across Simulation, 3D
Earth, Operations Control, Analytics, Design Lab, Digital Twin, Sustainability,
Intelligence, and Academy. See
[`docs/AUTONOMOUS_SYSTEMS.md`](docs/AUTONOMOUS_SYSTEMS.md).

Phase 15 consolidates the platform into **four primary environments** —
**Simulation** (`/simulation`), **Engineering** (`/engineering`), **Intelligence**
(`/intelligence`), and **Explore** (`/explore`) — with a unified landing screen at
`/`, contextual sub-navigation for internal tools, and cross-environment
integration. Simulation is the central environment with a compact top bar
(scenario, status, save/load, time, transport/speed), a larger 3D viewport, a
collapsible tool panel (layers, scenario, disruptions, history, settings), and a
contextual inspector covering satellites, ground stations, links, autonomous
agents, and orbital-plane groups. Engineering groups the Infrastructure
Designer, Mission and Operations Planner, and Optimization Laboratory;
Intelligence groups System Analysis, Resilience and Risk, and Autonomous
Systems; Explore groups Real-World Space, Space Sustainability, and Academy and
Experiments. Vulnerability, dependency, topology, and overview findings can jump
directly to the affected infrastructure in Simulation while preserving the
active scenario and simulated time; Digital Twins can be opened as working
scenarios in Simulation. All previous routes remain available as compatibility
wrappers, and existing saved designs, saved scenarios, layer preferences,
onboarding state, and tutorial progress are preserved without migration. See
[`docs/WORKSPACE_CONSOLIDATION.md`](docs/WORKSPACE_CONSOLIDATION.md).

Phase 16 upgrades the Earth into a high-fidelity planetary environment without
changing orbital mechanics, simulation time, satellite/station positions, link
calculations, or coverage models. It adds quality-tiered surface imagery
(1024–4096 px), shader-based day/night illumination with NASA night lights,
elevation-driven terrain displacement and relief, a separate atmosphere shell,
independent sim-time-driven clouds with adjustable opacity, Natural Earth
country boundaries (1:110m plus lazy 1:50m at High quality), a 30° graticule,
selective country/city labels, and a coarse approximate elevation inspection
grid. Five Earth view modes (Natural Earth, Infrastructure, Coverage, Terrain,
Sustainability) and Low/Medium/High/Auto quality settings are available in the
compact Layers panel. Users can right-drag to pan, click the globe to inspect
geographic coordinates/country/region/nearest city/nearby infrastructure, and
search countries, cities, coordinates, stations, or satellites to focus the
camera smoothly. Infrastructure markers and links gained contrast backing for
readability over the detailed surface. See
[`docs/EARTH_RENDERING_ARCHITECTURE.md`](docs/EARTH_RENDERING_ARCHITECTURE.md),
[`docs/GEOGRAPHIC_DATA_SOURCES.md`](docs/GEOGRAPHIC_DATA_SOURCES.md), and
[`docs/RENDERING_PERFORMANCE.md`](docs/RENDERING_PERFORMANCE.md).

### Working now

- **High-fidelity Earth and geographic inspection (`/simulation`)**: custom
  day/night surface shader with NASA night lights, elevation-driven terrain
  displacement/relief and hypsometric Terrain mode, separate solar-aware
  atmosphere shell, independent cloud sphere with simulated-time drift and
  opacity control, Natural Earth boundaries/grid/selective labels, five Earth
  view modes, Auto/Low/Medium/High quality tiers, smooth camera focus/reset
  with right-drag panning, geographic click inspector, and search/focus for
  countries, cities, coordinates, ground stations, and satellites. Quality
  tiers load only their own local textures (1024/2048/4096) and dispose old
  resources; simulation state and coordinates are unchanged.

- **Four-environment navigation and landing (`/`, `/simulation`, `/engineering`,
  `/intelligence`, `/explore`)**: exactly four primary sidebar entries with
  environment-specific sub-navigation; unified landing page with Open Simulation
  CTA, Continue your work (active scenario/time, recent environment, saved
  designs/scenarios, Academy progress), recommended experiments, and Academy
  entry; responsive drawer and collapsible panels. See
  [`docs/WORKSPACE_CONSOLIDATION.md`](docs/WORKSPACE_CONSOLIDATION.md).

- **Autonomous Systems (`/autonomy`)**: dominant 3D Earth with actual agent
  rings, message/coordination lines, and selected/alert labels; compact runtime
  overview; tabs for Agent Network, Agent Configuration, Mission Coordination,
  Decision Analysis, and Autonomy Laboratory; contextual agent inspector;
  complete decision history with candidate scoring and constraints; SVG
  coordination graph from real relationships/messages; pending approvals,
  pause/disable/override controls, audit log, policy comparisons, four guided
  experiments, and a tutorial driven by actual interactions. Agent logic is pure
  TypeScript under `lib/agents/**`; simulated agents are educational models, not
  real spacecraft autonomy or certified collision avoidance. See
  [`docs/AUTONOMOUS_SYSTEMS.md`](docs/AUTONOMOUS_SYSTEMS.md).

- **Space Sustainability (`/sustainability`)**: dominant 3D Earth with real
  catalog objects, hypothetical objects and simulated fragments, layer toggles,
  region highlight, time playback, and object inspector/compare; documented
  exploration regions and mean-altitude shell density; deterministic broad-phase
  geometric conjunction screening with progress/cancel and JSON report;
  conjunction inspector with relative encounter projection, separation-vs-time
  chart, and foundational/intermediate/advanced explanations; isolated avoidance
  laboratory with RTN Δv and element adjustment, recalculated closest approach,
  resource/mission tradeoffs and saved proposals; seeded debris generation,
  propagation, impact and bounded cascade; long-term population model with
  policies A–D and transparent metrics; Clean Up Earth's Orbit challenge; four
  guided experiments; and links into Real-World Space, Design Lab, Operations
  Control, Intelligence, Analytics and Academy. See
  [`docs/SPACE_SUSTAINABILITY.md`](docs/SPACE_SUSTAINABILITY.md).

- **Real-World Space (`/real-world`)**: public orbital catalog pipeline
  (CelesTrak GP adapters, optional server-only Space-Track credentials, bundled
  offline snapshot, local TLE import), validation/deduplication, provenance and
  freshness (`REAL DATA`, `CALCULATED`, `SIMULATED`, `ASSUMED`), SGP4 propagation
  (`satellite.js`) with Vallado reference-vector tests, shared Earth 3D scene
  with category-colored markers and orbit paths, camera follow, playback time
  controls, search/filter/sort, inspector, fresh/aging/stale/expired states,
  observer look angles and approximate pass prediction (bisection + golden
  section) with elevation chart, sky path and timeline, orbital distribution
  analytics and population heatmap, comparison against saved designs/custom
  configurations, and an isolated **Digital Twin Mode** built on the existing
  engine with hypothetical capabilities, stations, disruptions, and reset
  isolation. See [`docs/REAL_WORLD_SPACE.md`](docs/REAL_WORLD_SPACE.md).
- **Cohesive aerospace console design system**: reusable background, surface,
  border, text, accent, status, spacing, typography, radius, panel, and motion
  tokens in `app/globals.css`; shared `.cf-panel`, `.cf-input`, `.cf-btn*`,
  `.cf-badge*`, and section-label primitives; status badges use labels, symbols,
  and color together.
- **Ten workspace modes**: Simulation, Infrastructure, Experiments, Analysis,
  Optimization, Infrastructure Intelligence, Design Lab, Operations Control,
  Real-World Space, and Space Sustainability use one application shell and
  shared state instead of duplicate pages. On desktop a compact
  sidebar, simplified header, dominant viewport, compact control dock, and
  336 px contextual panel share one screen. Analysis and Optimization share
  `/analytics` with a workspace switch and show only the active group's tabs.
- **Engineering Design Laboratory (`/design`)**: custom satellite and ground
  station builder with validated circular orbital editing, presets, category,
  capacity, power, and operational settings; interactive 3D globe and map
  placement; visible constraints/budgets and illustrative relative cost model;
  six engineering objectives including balanced weights; isolated deterministic
  evaluation with progress/cancel, selected disruption tests, Infrastructure
  Intelligence findings, structured reports, saved-report comparison with
  equivalent-condition checks, and a constraint-aware heuristic optimizer with
  explicit Accept/Reject proposals. Includes four engineering challenges
  (Global Communication Network, Resilient Constellation, Remote Communities,
  Maximum Performance/Minimum Cost) with fixed criteria and debriefs, a 3D
  design preview with actual propagation/network links and change
  classification, browser persistence (`conflux.designs.v1`), and Academy
  design explanations. All results are simplified model outputs; costs are
  relative illustrative units.
- **Operations Control (`/operations`)**: simulated-time operations with a
  deterministic event scheduler (satellite/station activation, outages and
  restoration, maintenance windows with concurrency and budget checks, capacity
  changes and upgrades, demand changes, power depletion, simplified
  repositioning, space weather, generated completion events), chronological
  and same-time deterministic ordering, pause/acceleration/reset behavior,
  strict-priority/proportional/throughput traffic allocation across emergency,
  critical-infrastructure, navigation-timing, scientific and general demand,
  five mission templates with real-telemetry evaluation, deterministic warnings
  and recommendations, isolated tested interventions with explicit apply only,
  six transparent resource budget categories, maintenance previews with
  alternatives, operational analytics, four guided challenges
  (`ops-72h-communications`, `ops-emergency-activation`,
  `ops-maintenance-without-blackout`, `ops-resource-allocation-crisis`), and a
  six-step guided tutorial. Failures are revalidated live and never execute
  twice; the end of the operational period auto-pauses the clock. All models
  are simplified and documented in [`docs/OPERATIONS.md`](docs/OPERATIONS.md).
- **Infrastructure Intelligence workspace (`/intelligence`)**: Overview
  (health, critical components, main vulnerabilities, capacity bottlenecks,
  network summary, tested recommendations), Dependency Explorer (typed direct,
  operational, alternative-route, shared-bottleneck, and geographic dependencies
  with individual criticality measures and removal consequences), Vulnerability
  Assessment (severity criteria, evidence, cause, consequences, mitigations),
  Stress Testing (single/multiple/regional/percentage/capacity/demand tests,
  custom simultaneous failures, progress/cancel, baseline comparison,
  propagation chains), and optional Network Topology (deterministic SVG graph,
  metrics, selectable nodes/inspector handoff). Analysis is pure TypeScript,
  cached and throttled, and stress/recommendation tests run in isolated copies
  without changing the active simulation.
- **Independent 3D visualization layers**: 25 layers — Earth surface,
  atmosphere, clouds, terrain, night lights, geographic boundaries,
  latitude/longitude grid, geographic labels, orbital trajectories, satellite
  markers, ground-station markers, active communication links, network
  connectivity highlighting, geographic coverage sampling grid, failed
  infrastructure, analytical highlights, environmental effects, disconnected
  components, degraded coverage areas, congested orbital regions, critical
  infrastructure, vulnerable infrastructure, dependency connections, capacity
  bottlenecks, and coverage weaknesses. The Layers popover supports Earth view
  modes, Earth quality/effect controls, and Save/Reset preferences in browser
  storage; toggles change presentation only and never alter simulation state.
  Default visibility avoids clutter; the graticule and analytical/advanced
  layers default off except environmental effects and core layers.
- **Advanced multi-stage scenarios:** five scenarios — the four Phase 7 scenarios plus Phase 8 **The Hidden Bottleneck** (`advanced-hidden-bottleneck`, hidden gateway, stress-test investigation, pre-disruption intervention, real T+90 s Tokyo outage, verifiable objectives) — with simulated-time
  schedules, event dependencies, deterministic behavior, objective evaluation
  with plain-language criteria, completion results summaries, and separate
  scenario/user intervention history. A `Scenario` panel inside Infrastructure
  shows the briefing, live objectives, active effects, restore/capacity/demand
  interventions, event timeline, congestion thresholds, and results summary.
  The Congested Orbit supports configurable orbital populations and user density
  thresholds; indicators are clearly labelled as density/plane occupancy, not
  collision probability. Advanced parameters stay inside `Collapsible` sections.
- **Direct and list-based selection**: satellites, ground stations, and
  communication links have consistent selected-state highlighting and 3D labels;
  the contextual panel has Inspect, Manage, and Network tabs, and selecting an
  object from the scene or a list shows only its relevant inspector. The Network
  tab shows a selected link's endpoints, type, capacity, utilization, distance,
  demand, status, and failure reason.
- **Clarified time controls:** labelled Play/Pause, fixed 1 s step, Reset with
  confirmation, speed presets with plain-language descriptions in tooltips and
  accessible labels (for example `60× = 1 simulated minute per second`), live
  UTC/T+ readouts, timeline event markers, and a scrubber that seeks to any
  fixed step and recalculates satellite positions, active links, outages,
  metrics, and event history at that timestamp (forward steps the engine;
  backward replays the scenario plus recorded user events).
- **Engine-backed satellite management:** search, category and status filters,
  add, edit (orbit, capacity, range, power), disable, restore, and confirmed
  remove all dispatch typed engine events (`SATELLITE_ADDED`,
  `SATELLITE_MODIFIED`, `SATELLITE_REMOVED`). Validation is shared with the
  engine; no satellite-management formulas live in components.
- **Refined disruption workflow:** selecting an infrastructure item preselects
  it as the disruption target; concise success/error toasts, a Latest change
  summary with direct/indirect counts, highlighted affected infrastructure,
  Event history with causal links, and confirmed Reset.
- **Guided experiments:** thirteen named guided tracks — The Broken
  Constellation, The Coverage Challenge, The Communication Blackout, The Global
  Ground Network, The Missing Satellite (recommended), The Ground Network
  Blackout, The Capacity Crisis, Design a Resilient Constellation, The Solar
  Storm, The Global Communications Crisis, The Congested Orbit, The Compound
  Failure, and The Hidden Bottleneck — reuse the existing scenario registry
  without duplicate scenario implementations. Advanced track progress derives from the real scenario
  objectives. The catalog leads with a
  clear title, one-sentence description, learning objective, estimated difficulty,
  time estimate, and primary start action; initial configuration/metrics,
  instructions/criteria, and result explanations are expandable. A track selector
  replaces the sidebar list below `lg`. Live progress for Experiments A–C appears
  in the catalog and the compact simulation ribbon.
- **First-time onboarding:** a non-blocking, dismissible welcome card gives one
  concise introduction and three clear paths: CONFLUX Academy, The Missing
  Satellite sample experiment, or independent exploration. It can be reopened
  from the header help button.
- **Optimization progress and working scenario:** the worker reports live
  candidate-evaluation progress and accepted steps; results are explicitly
  labelled heuristic best-found, not a global optimum. `Apply to working
  scenario` loads the best-found configuration into an in-memory working
  scenario while preserving the baseline scenario in the registry.
- **Responsive and accessible:** on narrow screens the viewport, compact
  controls, and context-panel header stay first; the context panel opens as a
  scrollable bottom sheet when expanded or when an object is selected. The
  navigation drawer uses the five workspaces plus Academy, analytics tabs wrap
  instead of overflowing, and experiments use a mobile track selector. Keyboard
  focus rings, native labelled controls, accessible disclosures,
  Escape-closable Layers and dialogs, reduced-motion support, and non-color
  status markers are included.
- **Performance-aware interface:** analytics panels are lazily loaded, the
  optimizer runs in a Web Worker with progress, 3D rendering still reads the
  clock per frame without React updates, and the app was exercised with a
  16-satellite / 8-station configuration.
- **Interactive 3D Earth and constellation** (React Three Fiber): drag to orbit,
  right-drag to pan, scroll or pinch to zoom, smooth reset/focus animation.
  Quality-tiered local NASA-derived day, night-lights, cloud, elevation, and
  water-mask textures; custom day/night/elevation shader; separate atmosphere
  and cloud layers; Natural Earth boundaries/grid/labels; geographic click
  inspector and search; seeded star field. Shadow/lighting direction advances
  with simulated UTC using a documented presentation-only solar model.
- **Two-body circular orbital mechanics**: analytic ECI position and velocity
  from Keplerian elements (`eccentricity === 0`), with period and circular speed
  formulas. Elliptical orbits are rejected with a clear error until a Kepler
  solver is added.
- **Ground stations**: geodetic latitude, longitude, and elevation define each
  station. Positions are converted with the shared geodetic → ECEF → ECI
  (GMST) → scene chain, so stations rotate with the Earth mesh. Six simulated
  stations span North America, South America, Europe, Africa, Asia, and Oceania.
- **Geometric visibility rules**: every satellite-ground pair checks operational
  status, local horizon, minimum elevation, Earth obstruction, and both range
  limits. Satellite-to-satellite links use the same ECI geometry and
  obstruction test, with an optional/configurable enable flag.
- **Dynamic communication network**: pure graph construction and algorithms
  (nodes, active edges, neighbors, connected components, isolated nodes,
  reachability, reachability to stations, latency-weighted Dijkstra shortest
  paths). Active links are recomputed on scheduled simulated intervals (1 s
  default) and immediately after accepted infrastructure events.
- **Simplified demand and capacity model**: each link is limited by the smaller
  endpoint capacity; default link demand or explicit per-node demand overrides
  (Mbps) are allocated locally in deterministic link-id order subject to link
  and endpoint remaining capacity. Unserved demand, overloaded link/node counts,
  remaining capacity, and utilization are reported. These are model values, not
  measured bandwidth or routing.
- **Formal typed event system**: discriminated `SimulationEvent` types with id,
  simulation timestamp, target payload, source (`user`/`scenario`/`automatic`),
  and optional description. Central validation, duplicate-id rejection, immediate
  network recalculation, history recording, and deterministic automatic ids.
  Supported events include satellite/station disable/restore, communication
  link failure/restore, power depletion/restoration and battery changes, demand
  changes, and orbit modification.
- **Grounded disruptions and cascades**: manually failed links persist in
  `failedLinkIds` and never reappear as active edges until restored; restoration
  uses current visibility and endpoint status. Power drains deterministically
  with simulation time and automatically disables a satellite below its
  operational threshold. Indirect consequences (lost ground access, isolated
  operational nodes, component splits, unserved demand) are derived from
  before/after graph snapshots with causal ids; disconnected nodes are not marked
  physically failed. Cascades terminate at an empty queue or a safe limit (16),
  with no duplicate processing.
- **Disruption controls, history, and comparison**: integrated panel to disable/
  restore satellites and stations, fail/restore links, set/restore battery
  energy, change demand, reset the experiment, and toggle affected highlighting.
  Chronological selectable event history shows source, direct effects, explained
  consequences, and causal links. Before/after table compares baseline vs current
  metrics with zero-baseline-safe percent change, plus a pure hypothetical
  single-node removal calculation.
- **Link inspection**: click an active/failed link in the scene or network list
  to inspect endpoints, type, status, capacity, offered/allocated/unserved
  demand, utilization, distance, elevation, latency, and failure reason; interrupt
  or restore it from the inspector.
- **Registered experiments and guided tracks**: Experiments A — The Missing
  Satellite, B — The Ground Network Blackout, and C — The Capacity Crisis
  (400 Mbps stations, 200 Mbps initial demand on initially linked satellites),
  plus D — Design a Resilient Constellation. Guided challenge tracks reuse
  these scenarios with different investigative goals. Outcomes emerge from the
  models, not scripts.
- **3D network layer**: ground-station diamond markers, spherical satellite
  markers, cyan satellite-ground links, amber inter-satellite links, red failed
  links, toggleable orange latest-event affected highlighting, degraded/offline
  styling, and clickable links. Endpoint positions are recalculated every frame
  from the same pure propagation and geodetic transforms. Selected nodes
  highlight their incident links and dim other links. Only links present in the
  engine snapshot are drawn.
- **Network analytics and inspector**: live totals, operational counts, active
  and failed link counts, link counts by type, ground-reachable satellites,
  connected components, isolated nodes, ground-unreachable satellites, reachable
  operational stations, available capacity, allocated/unserved demand,
  overloaded link/node counts, average visibility, density, average node degree,
  largest component size, and average link utilization; clickable connections,
  components, isolated infrastructure, and node degrees are listed.
- **Ground-station management**: select a station, add a station, edit
  coordinates/elevation/minimum elevation/range/capacity/metadata, enable or
  disable it, and remove it with inline confirmation. Every change is a typed
  event; invalid values show an inline error and leave state unchanged.
- **The Global Ground Network scenario**: the 12-satellite AURORA constellation
  (3 planes) plus 6 regional stations with satellite-to-ground and
  inter-satellite links enabled, and investigation prompts. The default launch
  variant **Global Ground Network — Expanded** uses the same assets with a
  longer inter-satellite range and 15 active links at launch. The original
  Global Ground Network and Demonstration Constellation remain selectable.
- **Satellite inspection, orbit editing, and events**: click a satellite or
  pick one from the list. The inspector shows live orbital state, network
  connectivity (visible stations, active links, connected satellites, status),
  battery/power rates and demand. Orbit fields remain editable with validation;
  disable, enable, and restore power dispatch typed events.
- **Simulation engine and orchestrator**: builds runtime satellite and station
  state, propagates analytically and advances battery energy on every fixed
  step, rebuilds the network on schedule or after events, and processes all
  typed events through one central validation/cascade pipeline with baseline
  capture and event history.
- **Modeled Earth orientation**: the Earth-fixed frame rotates by GMST computed
  from the simulated UTC clock. At 60× the Earth visibly rotates.
- **Deterministic simulation clock**: fixed 1 s timestep, 60× default rate;
  Start/Pause, single fixed step, Reset, and speed presets (1×, 10×, 60×, 300×,
  1800×). Real frame deltas are clamped and converted to whole fixed steps with
  an accumulator.
- **Application shell** (dark aerospace console): sidebar navigation, header
  with live simulated UTC, mobile drawer, responsive workspace.
- **Resilience overview and score**: separate availability, network
  connectivity, capacity/demand, and geographic coverage dimensions;
  CONFLUX-defined `R = 100 × Σ wᵢxᵢ`, where xᵢ are availability, connectivity,
  coverage, and demand served, with 0.25 neutral default weights, immediate
  recalculation when weights change, visible component contributions, explicit
  handling of missing metrics, and a separate baseline-relative performance
  ratio `P = served demand after ÷ baseline served demand` with zero-baseline
  handling.
- **Geographic coverage sampling**: deterministic lat/lon grid points evaluated
  with satellite altitude/position, explicit minimum elevation, and spherical
  Earth line-of-sight; geometric visibility, operational coverage, and
  ground-network-access definitions; Global, regional, and custom target areas;
  documented sampling limitations.
- **Bottleneck analysis**: hypothetical single-node removal on isolated copies
  (active simulation untouched), Tarjan articulation points, transparent
  criticality formula with exposed component losses, overloaded/near-capacity
  links, high-utilization stations, constrained satellites, and 3D highlight.
- **Network optimizer**: independent deterministic greedy local search in a Web
  Worker, cloned immutable configurations, relative simulated cost/budget model,
  six objectives, budget/count/coverage/connectivity/demand/post-disruption
  constraints, candidate satellites/stations/orbit adjustments/capacity/demand,
  explicit no-feasible reporting, and best-found (not global optimum) labeling.
- **Disruption testing, comparison, and time series**: repeatable typed-event
  disruption tests with restoration, shared-epoch/shared-time scenario comparison
  with tables, Recharts charts, and configuration differences, and multi-time
  sampling with averages, minimums, full-connectivity fraction, outage intervals
  and durations, plus 3D preview of proposed/custom infrastructure.
- **Analytics workspace** (`/analytics`): Overview, Bottlenecks, Optimize,
  My Design, Compare, and Time Series tabs, with state preserved across 3D
  navigation and contextual explanations of redundancy, bottlenecks, coverage,
  capacity utilization, resilience, and trade-offs.
- **Scenario Lab and Experiment D**: `/experiments` lists Experiments A–D.
  Experiment D — Design a Resilient Constellation provides an 8-satellite /
  4-station baseline, 1,400 simulated budget, coverage/connectivity/disruption
  targets, candidate additions, interactive design evaluation, optimizer
  recommendation, and same-condition comparison. Outcomes are calculated by the
  real engine, not scripted.
- **Scenario persistence layer**: storage adapter abstraction with localStorage
  and in-memory adapters, versioned envelope, corrupt-data and failure handling.
- **Phase 8 testing:** 374 passing tests across 36 suites cover the wider suite plus dependency/criticality/vulnerability/topology/stress/propagation/recommendation analysis, isolation, caching, Hidden Bottleneck, Solar Storm power reserves, Academy integration, and intelligence UI panels. The full suite covering clock, transforms, orbits,
  ground stations, visibility, graph, network, engines, scenarios, storage,
  events, disruptions, cascades, resilience metrics, bottlenecks, optimization,
  comparison, time series, Experiment D, satellite CRUD, layer/interface state,
  guided experiments and progress, working-scenario isolation, Academy engine and
  workflow, and React component tests for progressive disclosures, inspectors,
  experiments, analytics workspace switching, navigation, layers, contextual
  panels, dialogs, status badges, and toasts.

### Not implemented yet (by design)

- Elliptical orbit propagation (Kepler equation) and orbital perturbations.
- Branching history, persisted replay logs, or snapshot checkpoints beyond the
  live session's deterministic fixed-step replay scrubber, and automatic in-run
  recovery policies beyond scenario effect expiry. `ScenarioTimeline` remains a
  read-only event list, not a scrubber.
- Physical space-weather propagation, RF interference propagation, and collision
  probability / conjunction assessment. Phase 7 space weather and interference
  are simplified engineering approximations; orbital congestion is a density
  indicator only.
- Capacity-aware routing/flow across multiple paths, queuing/congestion dynamics,
  and overload-triggered secondary failures.
- Detailed power subsystem (eclipse, solar panel sizing, thermal) and RF budgets.
- Persisting optimizer proposals or full scenario workspace state through
  `scenarioStorage` across a full page reload (saved custom designs and saved
  design reports persist separately through `designStorage`; the active
  simulation scenario remains in-memory).
- Continuous coverage/time-series guarantees beyond configured sampling grids
  and intervals; greedy optimization is not a global optimality proof.
- Instanced rendering for very large satellite constellations; markers remain
  individual meshes rendered from engine positions.
- Real spacecraft telemetry, operational status/health, communication capacity,
  and actual network links. Public orbital data does not contain these, and
  Real-World Space never fabricates them; Digital Twin capabilities are
  explicitly labeled hypothetical assumptions.
- TEME→J2000/GCRF conversion, WGS-84 ellipsoidal geodetic conversion, and
  eccentric SGP4 motion inside the Digital Twin engine (it uses an equivalent
  circular orbit derived from the real elements).
- Verified live CelesTrak/Space-Track network access in the development
  environment; the adapters support live retrieval and are tested with injected
  responses, while failures fall back to labeled cache/bundled data.

See `docs/DEVELOPMENT_ROADMAP.md` for completed phases and limitations.

## Technology stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16.5 (App Router, Turbopack), React 19.3 |
| Language | TypeScript 5.9, strict mode (`noUncheckedIndexedAccess`) |
| Styling | Tailwind CSS v4 (design tokens in `app/globals.css`) |
| Icons | Lucide React |
| 3D | Three.js 0.187, React Three Fiber 9, Drei 10 |
| State | Zustand 5 (stores host orchestration; physics and graph logic live in lib/simulation) |
| Analytics charts | Recharts 3 (dynamically imported client-side) |
| Testing | Vitest 5, jsdom, React Testing Library (component and unit tests) |
| Quality | ESLint 10 (`eslint-config-next` core-web-vitals + TypeScript), `tsc --noEmit` |
| Persistence | Browser localStorage behind a `StorageAdapter` interface |
| Orbital data / propagation | Public GP/OMM data via server-side Next.js API route (`satellite.js` SGP4; optional server-only Space-Track credentials; bundled offline fallback) |

No user accounts, paid APIs, or external runtime asset host are required. One optional server-side catalog API route (`/api/real-world/catalog`) reads public GP data; if it cannot reach the provider it returns labeled cached or bundled data. Optional Space-Track credentials stay on the server.

## Requirements

- Node.js **24.15 or later** recommended (required by Vitest 5 / jsdom 31).
  npm 10+.

## Setup and commands

```bash
npm install        # install dependencies
npm run dev        # start the dev server at http://localhost:3000
npm run build      # production build
npm run start      # serve the production build
npm run lint       # ESLint
npm run typecheck  # TypeScript, no emit
npm test           # run Vitest once
npm run test:watch # Vitest in watch mode
```

Open <http://localhost:3000>. The root route is the unified CONFLUX landing screen; open `/simulation` or choose an environment from the landing page or sidebar.

### Routes

| Route | Description |
| --- | --- |
| `/` | Unified landing screen: concise description, Open Simulation CTA, Continue your work, four environment overview, recommended experiments, and Academy link |
| `/simulation` | Central environment: 3D Earth, layers, satellites, ground stations, links, compact top bar (name, status, save/load, time, controls, speed, Tools), collapsible tool panel (layers/settings/scenario/disruptions/history/analysis), timeline, and contextual inspector (satellites, stations, links, agents, orbital-plane groups) |
| `/engineering` | Engineering environment with contextual tools: `?tool=designer` Infrastructure Designer, `?tool=planner` Mission and Operations Planner, `?tool=optimization` Optimization Laboratory |
| `/intelligence` | Intelligence environment with contextual sections: `?section=analysis` System Analysis, `?section=resilience` Resilience and Risk, `?section=autonomy` Autonomous Systems |
| `/explore` | Explore environment with contextual sections: `?section=real-world` Real-World Space, `?section=sustainability` Space Sustainability, `?section=academy` Academy and Experiments (`&view=experiments`) |
| `/api/real-world/catalog` | Server-only catalog endpoint (`source=celestrak\|spacetrack\|bundled-snapshot`, `refresh=1` optional, CelesTrak-only `group=` whitelist for active/debris/rocket-bodies and three debris clouds capped at 300 sampled records); keeps credentials server-side and returns provenance/freshness/fallback state |
| `/design` | Compatibility wrapper: opens Engineering on Infrastructure Designer; preserves the five-stage Design Laboratory, isolated evaluation/optimization, reports/comparison/challenges, 3D preview, and "Operate saved design" handoff |
| `/operations` | Compatibility wrapper: opens Engineering on Mission and Operations Planner; preserves Operations Control missions, schedule/timeline, assets, maintenance, communication resources, decision support, analytics, and guided challenges |
| `/analytics` | Compatibility workspace (Analysis/Optimization switch): Overview, Bottlenecks, Optimize, My Design, Compare, Time Series, Sustainability; also reachable through Intelligence → Resilience and Risk and Engineering → Optimization Laboratory |
| `/autonomy` | Compatibility wrapper: opens Intelligence on Autonomous Systems (agent network overlay, configuration, coordination, decision analysis, laboratory, approvals, audit, comparisons, experiments, tutorial) |
| `/real-world` | Compatibility wrapper: opens Explore on Real-World Space (catalog, SGP4 tracking, passes, provenance/freshness, comparison, Digital Twin, introduction) |
| `/sustainability` | Compatibility wrapper: opens Explore on Space Sustainability (environment, conjunction screening, avoidance lab, debris lab, long-term scenarios, Clean Up Earth's Orbit challenge, experiments) |
| `/academy` | Compatibility wrapper: opens Explore on Academy and Experiments (Academy view); six interactive guided missions/tutorials using real simulation and registered scenarios, saved progress, explanations, reset |
| `/experiments` | Compatibility wrapper: opens Explore on Academy and Experiments (Experiments view); thirteen guided tracks built on the scenario registry with live progress and expandable instructions/results |

### Try it

1. Open `/` (landing) or `/simulation`. The first visit shows a non-blocking
   welcome guide with three entry points: **Start Learning** (introductory
   tutorial), **Explore a Simulation** (The Missing Satellite), and **Start
   Building** (Infrastructure Designer with a baseline design), plus **Skip for
   now**; reopen it from the `?` button. The default simulation scenario is
   **Global Ground Network — Expanded**: 12 satellites on three
   colored orbital rings, six pink ground-station diamonds, and 15 active cyan
   satellite-ground / amber inter-satellite links at launch. AURORA-10 is
   preselected in the inspector, and a compact core legend sits at the
   bottom-left of the scene. Use the header **What am I
   looking at?** button at any time for contextual explanations and inspect mode.
   Open `/academy` to start, resume, replay, or reset the five guided missions.
2. Open **Layers** in the viewport to choose an Earth view mode (Natural Earth,
   Infrastructure, Coverage, Terrain, or Sustainability), set Earth quality and
   cloud opacity/atmosphere intensity, and toggle any of the 25 visualization
   layers. Try **Geographic coverage**, **Network connectivity**, or
   **Congested orbital regions**, then **Save** or **Reset** preferences. These
   toggles change presentation only. Use **Find** to focus a country, city,
   coordinate pair, ground station, or satellite, and click the globe to open
   the geographic inspector (right-drag pans; drag still rotates).
3. Click a pink ground-station marker or select a station in **Context panel →
   Manage → Ground stations**. The **Inspect** tab shows coordinates, elevation,
   region, operational status, capacity, visible satellites, and active links.
4. Press **Play** and choose 300× or 1800×. Links appear and disappear as
   satellites pass over stations and cross the horizon, and the Network tab
   updates counts, components, isolated nodes, and reachable stations. Press
   **Pause** to stop.
5. Expand **Disruptions** in the Inspect tab (or select a station first, which
   preselects it as the target). Press **Disable station**. Its active links
   disappear, the disruption counter rises, the Latest change summary and Event
   history update, and network metrics change immediately. Press **Restore
   station** to bring it back.
6. In **Manage → Ground stations**, click **Add ground station**, enter a name
   and coordinates (for example Tokyo at latitude 35.6762, longitude 139.6503),
   and submit. The new station appears on the globe and participates in
   visibility and link checks immediately. Satellites support add, edit (orbit,
   capacity, range, power), disable, restore, and confirmed remove in **Manage →
   Satellites**.
7. Click a satellite marker or choose one in **Manage → Satellites**, then open
   **Inspect**. The compact inspector first shows altitude, period, inclination,
   active links, and status. Open **Orbit, position & editing** or **Power &
   connections** when you need advanced details. The selected object gets a 3D
   label and its active links are highlighted.
8. Use the **Scenario** selector to switch scenarios. Expand **About this
   scenario** for its description and reference notes. Choose **The Solar Storm**,
   **The Global Communications Crisis**, **The Congested Orbit**, **The
   Compound Failure**, or **The Hidden Bottleneck** to open the **Scenario**
   panel in the Infrastructure context panel: watch scheduled events appear on
   the timeline, restore offline components under **Intervene**, adjust
   congestion thresholds/population, and read the completion **Results summary**
   with explicit objective criteria.
9. Open `/experiments` to choose one of thirteen guided tracks. **The Missing
   Satellite** is recommended; the active track shows live progress above the
   viewport and in the catalog. The five advanced tracks open the advanced
   scenarios with their configurable options.
10. Open `/intelligence` from the navigation for **Infrastructure Intelligence**.
    Use Overview for health/critical components/vulnerabilities/recommendations,
    Dependencies to inspect a selected component, Vulnerabilities for evidence and
    mitigations, Stress Testing to run isolated what-if failures with progress and
    cancel, and optional Topology for the graph view. Use **3D intelligence
    layers** to return to the Earth view and toggle critical/vulnerable/dependency/
    bottleneck/coverage layers; toggles never change simulation state.
11. In **Disruption controls**, pick a satellite, station, or link and apply a
    disruption: disable a satellite or station, fail a link, lower a battery to
    trigger power depletion, or change node demand. Use **Event history** to
    inspect direct effects and explained indirect consequences, and **Before /
    after** to compare baseline vs current metrics. Restore infrastructure from
    the controls, the selected-object inspector, or the link inspector. Reset
    buttons ask for confirmation because they clear events and edits.
12. Select a satellite or ground station to see the **Hypothetical node removal**
    calculation (it never changes the simulation). In the **Network** tab, click
    a connection to inspect its endpoints, type, capacity, utilization, distance,
    status, and failure reason.
12. Open `/experiments`, choose **Experiment D — Design a Resilient
    Constellation**, and open the Analytics workspace. In **Optimize**, run the
    optimizer to see live worker progress and a best-found feasible proposal under
    the 1,400 budget. Use **Apply to working scenario** to inspect it in 3D
    without changing the baseline. In **My Design**, select candidate additions
    and evaluate your design. In **Compare**, compare your design or the optimizer
    recommendation with the baseline under equivalent conditions. Use
    **Bottlenecks** for 3D highlighting and **Time Series** to inspect sampling.

13. Open `/operations`. The assets tab shows the operational picture; use the
    tabs to create a mission, schedule an event, plan maintenance, adjust
    demand/allocation policy, review warnings and tested interventions, read
    analytics, or load one of the four guided Operations Challenges. The
    **Guided tutorial** button walks through inspecting status, creating a
    mission, scheduling an event, advancing time, responding to a warning, and
    evaluating a mission. If you start from `/design`, use **Operate saved
    design** to operate a working-scenario copy without overwriting the saved
    design.
14. Open `/real-world`. Accept or skip the six-step introduction; the catalog
    loads from CelesTrak, or shows a clearly labeled cached/bundled fallback if
    the provider is unreachable. Search/filter the catalog, select a satellite
    to see its sourced elements and CALCULATED SGP4 position, use **Follow** and
    the playback controls, open **Passes** for an observer and predict passes,
    open **Analytics** to explore actual distributions, open **Compare** to
    compare real satellites against a saved design or custom configuration, and
    open **Digital Twin** to load selected satellites and hypothetical stations
    into an isolated simulation, disable a satellite, and observe SIMULATED
    metrics. Use the four guided experiments to see progress from real actions.

## Project structure

```text
app/                          Next.js routes (/, /simulation, /engineering, /intelligence, /explore) plus legacy compatibility routes (/experiments, /analytics, /design, /operations, /real-world, /sustainability, /autonomy, /academy) and server API route app/api/real-world/catalog
components/
  layout/                     AppShell, Sidebar, Navigation, Header, ModuleNotice
  education/                  ExplanationButton, ExplanationDialog, WhatAmILookingAt
  tutorial/                   TutorialProvider, TutorialOverlay, AcademyCatalog,
                              useAcademyLauncher
  simulation/                 Workspace, Viewport, LayerControls, Controls, Timeline, Status
  space/                      EarthScene, Earth (re-export), SpaceEnvironment, SatelliteLayer,
                              Satellite, OrbitalPath, GroundStationLayer,
                              GroundStationMarker, CommunicationLinkLayer,
                              CommunicationLink, CoverageLayer, PreviewInfrastructureLayer,
                              IntelligenceOverlayLayer, AgentOverlayLayer,
                              satelliteVisuals, networkVisuals, sceneConstants
    earth/                    Earth, EarthTerrain, EarthClouds, EarthAtmosphere,
                              EarthLighting, EarthLayerManager, EarthCameraController,
                              EarthQualitySettings
    geography/                GeographicBoundaries, GeographicGrid, GeographicLabels,
                              GeographicSelectionMarker, GeographicInspector, GeographicSearch
  infrastructure/             InfrastructurePanel, SatelliteManager, SatelliteForm,
                              SatelliteInspector, OrbitEditor, GroundStationInspector,
                              GroundStationManager, GroundStationForm, NetworkInspector,
                              DisruptionPanel, EventHistory, DisruptionAnalysis, LinkInspector
  analytics/                  ResilienceWorkspace, OverviewPanel, BottleneckPanel,
                              OptimizationPanel, DesignPanel, ComparisonPanel,
                              TimeSeriesPanel, Recharts charts, 3D helpers
  intelligence/               IntelligenceWorkspace, OverviewPanel,
                              DependencyExplorerPanel, VulnerabilityAssessmentPanel,
                              StressTestingPanel, TopologyPanel, RecommendationList
  design/                     DesignLaboratory, DesignScene, ObjectivesStage,
                              InfrastructureStage, OrbitalNetworkStage, SimulateStage,
                              EvaluateCompareStage, OrbitEditor, GeographicPicker,
                              DesignOptimizerPanel, DesignReportView,
                              DesignComparisonPanel,
  operations/                 OperationsWorkspace, AssetsPanel, SchedulePanel,
                              MaintenancePanel, MissionPanel, ResourcesPanel,
                              SupportPanel, AnalyticsPanel, ChallengesPanel,
                              InterventionOutcomeCard, ui
  real-world/                 RealWorldWorkspace, RealWorldScene, CatalogPanel,
                              SelectedSatelliteInspector, PassesPanel,
                              AnalyticsPanel, ComparePanel, DigitalTwinScene,
                              DigitalTwinPanel, ExperimentsPanel, SourcePanel,
                              RealWorldIntro, ui (shared labels/format helpers)
  autonomy/                   AutonomyWorkspace, AgentNetworkPanel,
                              AgentConfigurationPanel, MissionCoordinationPanel,
                              DecisionAnalysisPanel, AutonomyLaboratoryPanel,
                              TutorialPanel, agentUi
  experiments/                ExperimentCatalog, ExperimentRibbon
  scenarios/                  ScenarioPanel, ScenarioTimeline, CongestionOverview
  onboarding/                 OnboardingDialog (non-modal, three starting paths)
  ui/                         StatusBadge, ConfirmDialog, ToastRegion, Collapsible
lib/
  simulation/
    core/                     SimulationClock, SimulationConfig, SimulationState,
                              SimulationEngine contract, SimulationEvent helpers,
                              SimulationOrchestrator
    space/                    coordinateTransforms, orbitalMechanics, groundStations,
                              visibility, satellites, SpaceSimulationEngine
    network/                  communicationGraph, capacity, networkModel, connectivityHighlight
    failures/                 power, eventValidation, impact, comparison
    environment/              effects, scenarioRun, orbitalCongestion
    analysis/                 defaults, resilience, configuration, evaluation,
                              disruptionTesting, bottlenecks, comparison
    intelligence/             hypothetical, dependencyAnalysis, criticality,
                              vulnerabilityAssessment, failurePropagation,
                              stressTesting, topologyAnalysis, recommendations,
                              intelligenceEngine
    optimization/             candidates, optimizer, workerProtocol
    design/                   designConfig, designObjectives, designEvaluation,
                              designDisruptions, designOptimizer, designComparison,
                              designChallenges
    shared/                   constants, random, units, validation, type re-exports
  agents/                     core (AgentCatalog, AgentLifecycle, AgentRuntime),
                              observation, decisions, communication, authorization,
                              tasks, coordination, policies, evaluation, experiments
  scenarios/                  demonstrationConstellation, globalGroundNetwork,
                              disruptionExperiments, resilienceExperiment,
                              advancedScenarios, scenarioEvaluation,
                              guidedExperiments, experimentProgress,
                              intelligenceFocus, scenarioRegistry
  operations/                 core (config, events, state, event scheduler),
                              resources (demand model, communication allocator,
                              resource manager), maintenance, analytics, missions,
                              decision-support, challenges
  real-world/                 catalog (records, search), data-sources (adapters,
                              bundled snapshot), ingestion (GP/TLE parsers,
                              validator, cache, ingestion service), propagation
                              (satellite.js SGP4, coordinate transforms, service),
                              tracking (observer geometry, pass predictor,
                              tracker, playback clock), provenance (source,
                              freshness), analytics, comparison, digital-twin
                              (factory, assumptions, isolated manager),
                              experiments, intro
  tutorial/                   tutorialEngine, tutorialMissions, operationsTutorialMission,
                              allTutorialMissions, observation, explanationRegistry,
                              tutorialStorage
  geography/                  coordinateTransforms (wraps simulation transforms),
                              solarPosition (presentation-only), geographicData,
                              geographicLookup, elevationData, terrainConfig,
                              data/countries.json, data/cities.json, data/elevationGrid.ts
  rendering/                  earthShaders, earthMaterials, textureManager,
                              renderingQuality, levelOfDetail, earthViewModes
  format/                     time.ts, geo.ts (display-only formatting)
  storage/                    StorageAdapter implementations, scenarioStorage, designStorage
  utils/cn.ts                 Conditional class-name helper
workers/                      optimization.worker.ts, designEvaluation.worker.ts,
                              designOptimizer.worker.ts
store/                        simulationStore (clock + orchestrator + scenario),
                              interfaceStore, scenarioStore, analyticsStore,
                              feedbackStore, tutorialStore, designStore,
                              operationsStore, realWorldStore, autonomyStore,
                              earthStore (quality/effects/mode/geographic selection/focus)
hooks/                        useSimulationClock, useSimulation, useSelectedEntity,
                              useIntelligenceReport, useDesignEvaluation,
                              useDesignOptimization, useClientReady, useEarthTextures
types/                        space, network, simulation, scenarios, analysis,
                              intelligence, design, operations, realWorld, agents, interface
tests/                        Vitest suites
docs/                         Architecture, models, roadmap, decisions, UX audit,
                              autonomous systems, operations, real world, sustainability
public/assets/earth/          Local Earth texture tiers + ATTRIBUTION.md
public/geography/             countries-50m.json (lazy High-quality boundaries)
```

## Architecture summary

- `lib/simulation/**` and `lib/scenarios/**` are pure TypeScript with no React,
  Next.js, Zustand, or Three.js imports.
- `simulationStore` owns the active scenario's `SimulationClock`, an
  orchestrator, and a `SpaceSimulationEngine`. It publishes UI snapshots at
  10 Hz. It contains no orbital, visibility, or graph algorithms.
- `SimulationEngine.step` propagates satellites and advances battery energy on
  every fixed step, rebuilds the network graph on the configured interval
  (default 1 s), and dispatches automatic power-depletion events when needed.
  Every accepted event immediately rebuilds the network, evaluates indirect
  consequences, records history, and processes legitimate automatic follow-ups;
  rejected events leave state unchanged.
- Ground-station visibility uses the station's geodetic → ECI position at the
  current simulated time, its local radial up vector, elevation, range, and a
  segment-to-sphere Earth obstruction test. Inter-satellite links use the same
  ECI geometry and test.
- The communication graph (`CommunicationGraph`) is a pure reusable structure
  with connected components, reachability, and latency-weighted shortest paths.
  `networkModel` builds links, station visibility lists, capacity allocations,
  and metrics from one simulation time.
- The R3F scene reads the clock directly each frame for Earth rotation,
  satellite positions, ground-station positions, and link endpoints, so 60 fps
  rendering does not trigger React re-renders. Link existence still comes only
  from the engine snapshot.
- Events are explicit typed changes with caller-assigned ids, sources, and
  simulation times for deterministic ordering. The store generates sequential
  `evt-0001` ids and resets the sequence on Reset or scenario load. Automatic
  events use deterministic `auto-...` ids and `causedByEventId`; every indirect
  consequence has `causeEventId`. Failed links persist in `failedLinkIds`
  separately from geometric visibility, and baselines are captured only at
  initialize/reset.

Details: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Simulation assumptions

**Modeled / approximation**

- Spherical Earth with mean radius 6,371,000 m (no WGS84 flattening yet).
- GMST from the IAU 1982 linear formula, UT1 ≈ UTC; precession, nutation, polar
  motion, and leap seconds are omitted.
- Two-body circular orbits only (`eccentricity = 0`): point-mass Earth, no
  drag, J2 oblateness, third-body gravity, radiation pressure, or maneuvers.
  Position and velocity are analytic in absolute simulated time.
- Ground stations are geodetic points on the same spherical Earth. Minimum
  elevation and range are editable constraints; Earth obstruction is a
  straight-segment versus sphere test.
- Communication links are straight-line geometric connections, not radio
  propagation simulations. Capacity, offered/allocated/unserved demand, overload,
  and utilization use a documented simplified local allocation model in Mbps,
  constrained by endpoint capacities and explicit per-node demand overrides; they
  are not measured bandwidth or real routing.
- Satellite power uses a simplified deterministic battery model (capacity/current
  Wh, consumption/generation W, operational threshold); available satellites
  change energy with simulated time and automatically fail below threshold.
  Offline satellites neither drain nor generate. No eclipse or spacecraft power
  subsystem is modeled.
- Failed links remain marked until explicitly restored; restoration and node
  restoration recalculate links from current visibility and endpoint status.
  Indirect consequences are derived from before/after graph snapshots; disconnected
  nodes stay operational and do not become physically failed.
- Link latency is one-way propagation at the speed of light in vacuum.
- Network rebuilds at most every `networkUpdateIntervalSeconds` of simulated time
  (1 s default) and immediately after accepted events. Between rebuilds, link
  existence can lag simulated time by at most that interval; render positions
  still track live endpoints.
- Fixed-step clock (1 s default), speed = simulated seconds per real second,
  0.25 s real-delta clamp, 1,000-step per-update cap with pending time kept.
- Default epoch: 2026-01-01T00:00:00Z = t = 0.
- Absolute time is stored as Unix seconds in double precision (~0.24 µs
  resolution at the 2026 epoch), which leaves sub-millimeter position jitter
  over an orbit.

**Real-World Space (Phase 12)**

- Public orbital data is retrieved through adapters (CelesTrak GP by default,
  optional Space-Track with server-only credentials, a fixed bundled offline
  snapshot, or local TLE import). Element age ≤2 h is current, ≤72 h aging, and
  >72 h stale; propagation warns after 7 days and is refused after 30 days.
- SGP4 uses `satellite.js` on TEME elements. TEME is treated as CONFLUX ECI
  without a TEME→J2000/GCRF rotation; ECEF uses the existing GMST model; geodetic
  coordinates use the existing spherical Earth (6,371 km). Real positions are
  CALCULATED, not live measurements.
- Real satellites do not expose capacity, power, operational status, priorities,
  or network links. Comparison coverage is a single-instant geometric fraction
  on a 30° grid at ≥10° elevation. Pass prediction samples 30 s by default, then
  refines rise/set with bisection and maximum elevation with golden-section
  search; it is geometric, approximate visibility only.
- Digital Twin Mode initializes from real orbital geometry as an equivalent
  circular orbit (preserving semi-major axis, inclination, and RAAN, with mean
  anomaly advanced to the Twin epoch), then runs the existing engine with
  ASSUMED capabilities (defaults: 500 Mbps satellite capacity, 3,000 km range,
  400 Wh battery, 120 W consumption, 180 W generation, 60 Wh threshold; stations
  800 Mbps, 3,000 km, 10° minimum elevation; inter-satellite links on). It is
  isolated from the catalog, source records, saved designs, scenarios, and the
  default simulation. See [`docs/REAL_WORLD_SPACE.md`](docs/REAL_WORLD_SPACE.md).

**Illustrative only (not simulation)**

- Scene sunlight direction (fixed; not a solar ephemeris).
- Procedural star field (fixed-seed PRNG).
- Earth textures, clouds, city lights, and atmosphere shader.
- Satellite/ground-station marker colours and shapes, orbit-ring and link
  colours, red failed links, orange latest-event affected highlighting, legends,
  selection halos, and link tube thickness are presentation only.

Full mathematics and limitations: [`docs/SIMULATION_MODELS.md`](docs/SIMULATION_MODELS.md).

## Tests

```bash
npm test
```

| Suite | Coverage |
| --- | --- |
| `tests/agentsCore.test.ts` | Phase 14 lifecycle validation, agent catalog capabilities, utility formula/scoring/explanations, autonomy authorization rules, deterministic decisions, constraints, bounded/reversible adaptation, task dependencies/completion, isolated policy/strategy comparisons, experiments/tutorial, and Design Lab autonomy isolation |
| `tests/agentsCoordination.test.ts` | Phase 14 modeled-link routing, capacity reservation, duplicates, delays, disconnected routes, delivery revalidation, capability-only task assignment, deterministic conflict resolution, approvals/rejections/overrides, pause/disable autonomy, and disruption recovery through real engine events |
| `tests/agentsStoreIntegration.test.ts` | Phase 14 store initialization from active simulation, operations activation, saved design storage preservation, agent creation/config/policy updates, simulation start, and activity tracking |
| `tests/simulationClock.test.ts` | Defaults, option validation, pausing, accumulation, float boundaries, speed changes, clamping, backlog cap, manual stepping, reset, deterministic slicing, immutable snapshots |
| `tests/coordinateTransforms.test.ts` | Unit helpers, geodetic ↔ ECEF round trips, cardinal points, GMST value and rate, sidereal day, ECI ↔ ECEF rotation, ECI → geodetic, scene mapping, Earth mesh rotation consistency |
| `tests/orbitalMechanics.test.ts` | Period, mean motion, circular speed, geometry, invariants, periodicity, analytic time independence, elliptical rejection, path sampling, plane keys, altitude conversion, validated orbit configuration |
| `tests/spaceSimulationEngine.test.ts` | Initial state and validation, analytic stepping, snapshot immutability, satellite disable/enable, orbit modification, rejected events, reset, determinism |
| `tests/simulationOrchestrator.test.ts` | Engine initialization, clock field overlay, stepped advance, snapshot throttling, manual step, reset, event dispatch, determinism |
| `tests/demonstrationConstellation.test.ts` | Seed determinism, varied planes/altitudes/inclinations/RAAN/categories, engine loading, distinct planes and positions |
| `tests/groundStations.test.ts` | Cardinal/known geodetic positions, elevation, GMST rotation, validation and edits, deterministic ids, Global Ground Network station distribution |
| `tests/visibility.test.ts` | Overhead/clear line of sight, horizon and minimum-elevation boundaries, range limits, Earth obstruction and tangency, offline endpoints, Earth rotation, satellite-satellite clear/blocked/range/offline |
| `tests/communicationGraph.test.ts` | Node/edge add/remove, neighbors/degree, components/isolated nodes, reachability to stations, Dijkstra shortest path and rerouting, empty graph |
| `tests/networkIntegration.test.ts` | Dynamic link creation/removal with orbital motion, disable/enable and orbit events, station add/edit/remove events, capacity/node constraints, scenario metrics consistency, configured rebuild interval, determinism |
| `tests/simulationConfig.test.ts` | Config validation, defaults/overrides, empty state factory |
| `tests/scenarioStorage.test.ts` | Scenario CRUD, envelope versioning, corrupt data handling, storage failure handling |
| `tests/eventSystem.test.ts` | Typed event validation, correct application, ordering, determinism, invalid/duplicate rejection |
| `tests/disruptions.test.ts` | Satellite/station/link failures and restoration, failed-link persistence, power stepping/depletion/restoration, demand below/equal/above capacity, unserved demand, overload/utilization, baseline/reset comparison |
| `tests/cascades.test.ts` | Direct vs indirect consequences, causal ids, cascade termination, no duplicate consequences, disconnected nodes remain operational, hypothetical node removal non-mutation |

| `tests/resilience.test.ts` | Availability, connectivity, capacity/demand, coverage sampling/definitions, composite score, weight validation/normalization, zero denominators, missing metrics, baseline ratio |
| `tests/bottlenecks.test.ts` | Tarjan articulation points, non-mutating node removal, critical ranking, capacity bottlenecks |
| `tests/optimization.test.ts` | Candidate generation, constraints/budget, objectives, invalid rejection, deterministic search, no-feasible handling, best-found ranking |
| `tests/comparison.test.ts` | Shared epoch/times, differences, metric rows, missing metrics, repeatable disruption tests |
| `tests/timeSeries.test.ts` | Sample counts/boundaries, averages/minima, outage intervals/durations, determinism |
| `tests/experimentD.test.ts` | Experiment D baseline, real-engine recommendation, budget/disruption constraints, comparison |
| `tests/satelliteManagement.test.ts` | Satellite definition validation, deterministic ids, partial changes, engine add/modify/remove events, invalid payload rejection, store actions |
| `tests/layersAndInterface.test.ts` | Layer metadata/default visibility, toggle/save/load/reset preferences, simulation-state isolation, workspace/tab/selection state, onboarding dismissal, bounded toast queue |
| `tests/guidedExperiments.test.ts` | Required guided tracks, scenario reuse, completion criteria, real-engine initial metrics, live progress and reset for Experiments A–C |
| `tests/environmentEffects.test.ts` | Environmental effect aggregation, space-weather power/capacity/degraded state and recovery, interference degradation/temporary outage, demand surge, orbital congestion calculations/validation/thresholds, scenario run initialization |
| `tests/advancedScenarios.test.ts` | Registry and initialization for five scenarios, configurable/validated orbital populations, simulated-time event ordering and dependency skip behavior, deterministic runs, five scenarios through completion, objectives/results/interventions/recovery, equivalent vs non-equivalent comparison, saved-configuration isolation, unchanged existing scenarios |
| `tests/phase7Components.test.tsx` | Scenario panel objectives/timeline/intervention/results rendering, no-scrubber timeline, recovery visual helpers, congestion thresholds/population restart, independent new layer toggles with simulation-state isolation |
| `tests/intelligence.test.ts` | Typed dependency graph and no-invented-dependency checks on known S–A–B network, centrality/articulation/bridges, criticality measures/formula/determinism, vulnerability evidence/severity, topology metrics/layout/fragmentation, all stress-test kinds, deep isolation of active state, supported propagation stages and secondary-failure distinction, batch limits/progress/cancel/combination caps, deterministic tested/untested recommendations validated by isolated action evaluation, cache reuse/invalidation, Hidden Bottleneck default vs intervention, Solar Storm power reserves, scenario focus and Academy concepts |
| `tests/intelligenceComponents.test.tsx` | New layer default-off and simulation-state isolation, Overview/Dependency/Vulnerability/Stress/Topology panel rendering, stress-test UI isolation, topology selection and inspector handoff, Hidden Bottleneck workspace banner/tabs |
| `tests/workingScenario.test.ts` | Isolated working-scenario loading, reset behavior, baseline preservation, optimizer progress callback, best-found application |
| `tests/phase6Components.test.tsx` | Six-mode navigation, layer popover toggles/save/reset, contextual panel tabs and satellite selection, non-color status badges, confirmation dialog, toast live region |
| `tests/tutorialEngine.test.ts` | Five missions / 33 steps, required concept registry and interface lookup/search, every condition type, incorrect actions, requirement mismatch, Continue gating, optional/core skip rules, pause/resume/exit/replay, branching, progress normalization |
| `tests/tutorialPersistence.test.ts` | Save/load current step and skips, completion persistence, pause/exit, replay, reset, corrupt/version handling, isolation from simulation state and saved scenario storage |
| `tests/tutorialWorkflow.test.ts` | Complete five-mission workflow against the real simulation: scenario loads, satellite/link selection, real satellite disable and event history, baseline/analytics metrics, and real optimizer execution |
| `tests/tutorialComponents.test.tsx` | Onboarding three paths, overlay validation/pause/skip/mission complete, explanation dialog and help panel inspect/search, inspector explanation access + real disable action, provider click recording on SimulationControls |
| `tests/uxRedesign.test.tsx` | Accessible disclosure behavior, compact satellite inspector with collapsed advanced controls, simplified experiment discovery and mobile selector, Analysis/Optimization workspace tab grouping |
| `tests/design.test.ts` | Satellite/station CRUD and immutability, orbit and geographic validation, versioned design/report persistence and corrupt-data handling, relative costs/budgets/capacity, constraint validation, deterministic isolated evaluation, coverage/network metrics, all seven disruption scenarios, objective formulas/weights/tradeoffs, saved-report comparison and condition warnings, heuristic optimizer limits/determinism/caps, design store save/open/duplicate/delete/report flow and explicit proposal staleness, active-simulation isolation, and all four engineering challenges solved from initial state through evaluation |
| `tests/designWorkspace.test.tsx` | Five-stage Design Laboratory rendering, baseline startup, infrastructure editing, dirty/save state, challenge startup, fallback isolated evaluation to report view, and active-simulation isolation |
| `tests/operationsScheduler.test.ts` | Operations scheduler simulated-time ordering, same-time tie breaking, no duplicate execution, live validation failures, cancellation, pause/acceleration, orchestrator auto-pause and reset |
| `tests/operationsAssets.test.ts` | Satellite activation/deactivation, power depletion and maintenance, station outage/restoration, simplified repositioning and capacity changes |
| `tests/operationsResources.test.ts` | Strict-priority/proportional/throughput allocation, overloaded links, unserved demand, demand/policy edits, budget categories and maintenance previews |
| `tests/operationsMissions.test.ts` | Five mission templates, validation, deterministic real-window evaluation, success/failure and scheduled/active states |
| `tests/operationsDecisionSupport.test.ts` | Real-state warnings, deterministic recommendations, isolated intervention tests, explicit apply and unsupported intervention handling |
| `tests/operationsChallenges.test.ts` | Four challenge definitions/scenarios, live evaluation, real Challenge 2 completion and Challenge 1 baseline failure |
| `tests/operationsIntegration.test.ts` | Operations store actions, demand seeding, reset, saved-design preservation, existing scenario compatibility and the operations tutorial |
| `tests/realWorldIngestion.test.ts` | OMM/GP and TLE parsing, checksum rejection, validation/deduplication, provenance, freshness thresholds, cache reuse, per-source cache isolation, CelesTrak/Space-Track adapter behavior (injected fetch, server-only credentials), bundled fallback, search/filter/sort |
| `tests/realWorldPropagation.test.ts` | Official Vallado SGP4 reference vectors (00005 at 0/360/720 min; 04632 at 0/−5,184 min), epoch/Unix time, expired/invalid errors, coordinate conversions, accuracy warnings, batch safety and trajectory sampling |
| `tests/realWorldTracking.test.ts` | ENU elevation/azimuth/range, thresholds and validation, SGP4 look-angle consistency, pass rise/set bisection and max elevation, cadence stability, polar no-pass geometry, expired-data notes and playback clock |
| `tests/realWorldTwinExperiments.test.ts` | Analytics distributions/groups, geometric comparison with saved and custom designs, equivalent-circular conversion, Digital Twin assumptions/engine/isolation/reset/actions, experiment progress and six-step intro |

**Space Sustainability (Phase 13)**

- Real catalog records keep their Phase 12 SGP4 positions and provenance;
  hypothetical satellites, generated fragments, and post-maneuver trajectories
  use an elliptic two-body Kepler propagator (no second SGP4). Operational
  status and category come only from named sources or explicit user-import
  classification assumptions; missing physical properties stay null.
- Orbital regions are exploration altitude bands: LEO (apogee ≤2,000 km), GEO
  belt (35,586–35,986 km mean altitude), MEO below the GEO belt, high/HEO for
  eccentric or above-GEO geometry. Density is object count per modeled
  mean-altitude shell volume (objects per million km³), not spatial flux or
  collision risk.
- Conjunction screening is geometric only: radial broad-phase intervals with a
  100 km guard, deterministic pairs capped at 500 by default (2,000 max),
  coarse sampling (60 s default), local-minimum detection, and golden-section
  refinement over adjacent samples; it reports miss distance and relative
  velocity in ECI meters and never calculates collision probability. No
  covariance exists in public GP data; records declare
  `operationalAssessment: false` and `collisionProbability: null`.
- Avoidance maneuvers are isolated impulsive RTN Δv or element adjustments
  propagated with the two-body model after the burn; the original record is
  never modified. Propellant mass uses the rocket equation with ASSUMED wet
  mass/Isp. Coverage is a single-snapshot 30° grid at ≥10° using the existing
  coverage model, not availability.
- Debris events are deterministic seeded fragmentation scenarios using RTN
  velocity perturbations, two-body propagation, and perigee/reentry/invalid
  discards; cascades trigger only on actual modeled fragment-base encounters
  within a bounded collision radius/generations/fragment caps. Long-term
  sustainability is an annual mean-field accounting model of deployment,
  retirement, disposal delay, natural decay, scenario debris generation and
  optional removal; it excludes spatial propagation, density-derived collisions
  and mission dynamics and produces no composite score. See
  [`docs/SPACE_SUSTAINABILITY.md`](docs/SPACE_SUSTAINABILITY.md).
- **Autonomous systems are deterministic educational simulations.** Agents
  observe actual `SimulationState`, communicate only over modeled active links,
  and execute only supported simulation/operations actions through centralized
  authorization. They do not represent real spacecraft autonomy or certified
  collision avoidance. Policies and comparisons use deterministic rules and
  transparent arithmetic, not generative AI or trained machine learning; policy
  adaptation is a bounded reversible weight adjustment and cannot broaden an
  agent's capability or approval rules. See
  [`docs/AUTONOMOUS_SYSTEMS.md`](docs/AUTONOMOUS_SYSTEMS.md).

Current result: **60 files, 578 tests, all passing.**

## Documentation

- [`AGENTS.md`](AGENTS.md) — purpose, principles, architecture, conventions,
  assumptions, commands, and rules for AI coding agents.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — modules, dependencies, data
  flow, rendering and persistence design, including the Phase 15 four-environment
  architecture.
- [`docs/WORKSPACE_CONSOLIDATION.md`](docs/WORKSPACE_CONSOLIDATION.md) — Phase 15
  audit, four-environment architecture, complete feature migration mapping,
  shared state, contextual inspectors, legacy route compatibility, and data
  migration/compatibility decisions.
- [`docs/EARTH_RENDERING_ARCHITECTURE.md`](docs/EARTH_RENDERING_ARCHITECTURE.md) —
  Phase 16 audit of the original Earth, coordinate transforms, surface/day-night
  shader, terrain, atmosphere, clouds, geographic layers, camera/search,
  infrastructure readability, verification, and limitations.
- [`docs/GEOGRAPHIC_DATA_SOURCES.md`](docs/GEOGRAPHIC_DATA_SOURCES.md) —
  Natural Earth country/city datasets, elevation data, texture resolutions and
  sizes, NASA/three.js attribution, licensing, and accuracy/cloud caveats.
- [`docs/RENDERING_PERFORMANCE.md`](docs/RENDERING_PERFORMANCE.md) — Phase 16
  quality tiers, texture/LOD strategy, estimated GPU memory, disposal, mobile
  optimizations, and what was and was not measured.
- [`docs/SIMULATION_MODELS.md`](docs/SIMULATION_MODELS.md) — math, frames,
  units, assumptions, limitations, and planned models.
- [`docs/OPERATIONS.md`](docs/OPERATIONS.md) — Phase 11 Operations Control
  architecture, scheduler, allocation, missions, maintenance, decision support,
  analytics, challenges, simplifications, and limitations.
- [`docs/REAL_WORLD_SPACE.md`](docs/REAL_WORLD_SPACE.md) — Phase 12 real-world
  sources, ingestion/caching/freshness, SGP4 and reference validation,
  coordinates, pass prediction, comparison, Digital Twin assumptions/isolation,
  labels, limitations, and commands.
- [`docs/SPACE_SUSTAINABILITY.md`](docs/SPACE_SUSTAINABILITY.md) — Phase 13
  object classification/data sources, regions/density, conjunction screening
  and closest-approach methodology, frames, maneuver model, fragmentation,
  long-term model, Clean Up Earth's Orbit challenge, integration, tests, and
  limitations.
- [`docs/AUTONOMOUS_SYSTEMS.md`](docs/AUTONOMOUS_SYSTEMS.md) — Phase 14 agent
  architecture, lifecycle, observation/state estimation, deterministic decision
  engine, policy formulas, communication routing, tasks, coordination and
  conflict resolution, autonomy levels/authorization, bounded adaptation,
  comparisons/experiments, integrations, performance, limitations, and testing.
- [`docs/SCENARIOS.md`](docs/SCENARIOS.md) — Phase 7/8 scenario reference (including The Hidden Bottleneck),
  disruption-model assumptions/limitations, objectives/results, and how to add
  registered scenarios.
- [`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md) — phases,
  completed work, next priorities.
- [`docs/DECISIONS.md`](docs/DECISIONS.md) — architectural decisions and
  reasoning.

## Assets and attribution

Earth textures are local public-domain NASA-derived imagery and MIT-licensed
three.js example maps; countries and cities are public-domain Natural Earth
vectors. See [`public/assets/earth/ATTRIBUTION.md`](public/assets/earth/ATTRIBUTION.md)
and [`docs/GEOGRAPHIC_DATA_SOURCES.md`](docs/GEOGRAPHIC_DATA_SOURCES.md) for
resolutions, sizes, sources, licenses, and limitations (clouds are a static
visual approximation, not live weather).

## Deployment

The app is a standard Next.js application that deploys to Vercel with the
default Next.js preset (`npm run build`). The only server-side route is
`/api/real-world/catalog`, which retrieves public GP data with a per-source
in-memory 2-hour cache and falls back to labeled bundled data on failure.
Optional `SPACETRACK_USERNAME` and `SPACETRACK_PASSWORD` environment variables
enable Space-Track on the server only; never expose them with a `NEXT_PUBLIC_`
prefix. No paid API or external runtime asset host is required.

## Next development phase

With Phase 16 complete, suggested next priorities (Phase 17) are: a measured
browser/WebGL profiling pass on desktop and physical mobile devices (FPS, GPU
memory, texture load and disposal); optional GPU-compressed texture pipeline
(KTX2/Basis) for further mobile memory savings; a higher-resolution elevation
or bathymetry dataset through an explicit geographic/terrain service if
engineering users need terrain-aware mask angles; physical atmospheric
scattering and optional live weather/cloud data with clear provenance; and
continued accessibility/responsive verification across all environments. See
[`docs/DEVELOPMENT_ROADMAP.md`](docs/DEVELOPMENT_ROADMAP.md).

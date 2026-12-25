# CONFLUX Workspace Consolidation (Phase 15)

This document records the Phase 15 audit, the four-environment information
architecture, the complete feature migration mapping, shared-state and
cross-environment integration decisions, compatibility rules, and known limits.
The phase is a consolidation and integration effort. It preserves the existing
simulation engine, models, scenarios, saved data, tutorials, autonomy engine,
real-world data pipeline, and sustainability models.

## 1. Original workspace architecture

Before Phase 15, the primary sidebar exposed a flat list of workspaces. Each
major feature owned a separate top-level route and sidebar entry:

| Original route | Original workspace | Main components / stores |
| --- | --- | --- |
| `/simulation` | Simulation plus an embedded `Infrastructure` mode | `SimulationWorkspace`, `SimulationViewport`, `SimulationControls`, `ScenarioPanel`, `DisruptionPanel`, `EventHistory`, `DisruptionAnalysis`, `InfrastructurePanel`, `SatelliteManager`, `GroundStationManager` |
| `/experiments` | Scenario Lab / guided experiment catalog | `ExperimentCatalog`, `ExperimentRibbon`, `guidedExperiments` |
| `/analytics` | Analysis and Optimization, with an internal workspace switch | `ResilienceWorkspace`, `OverviewPanel`, `BottlenecksPanel`, `OptimizationPanel`, `CustomDesignPanel`, `ComparisonPanel`, `TimeSeriesPanel`, `SustainabilityPanel`, `useAnalyticsStore` |
| `/design` | Engineering Design Laboratory | `DesignLaboratory`, five stage components, `DesignScene`, `useDesignStore`, design workers |
| `/operations` | Operations Control / mission and operations planner | `OperationsWorkspace`, operations panels, `useOperationsStore`, operations scheduler/missions/resources/challenges |
| `/intelligence` | Infrastructure Intelligence analysis | `IntelligenceWorkspace`, `OverviewPanel`, `DependencyExplorerPanel`, `VulnerabilityAssessmentPanel`, `StressTestingPanel`, `TopologyPanel`, `RecommendationList` |
| `/autonomy` | Autonomous Systems | `AutonomyWorkspace`, `AgentNetworkPanel`, `AgentConfigurationPanel`, `MissionCoordinationPanel`, `DecisionAnalysisPanel`, `AutonomyLaboratoryPanel`, `useAutonomyStore`, agent engine |
| `/real-world` | Real-World Space and isolated Digital Twin | `RealWorldWorkspace`, catalog/tracking/compare/twin panels, `useRealWorldStore`, SGP4 adapters |
| `/sustainability` | Space Sustainability | `SustainabilityWorkspace`, environment/conjunction/avoidance/debris/long-term panels, `useSustainabilityStore`, sustainability engine |
| `/academy` | CONFLUX Academy | `AcademyCatalog`, `TutorialOverlay`, `TutorialProvider`, `useTutorialStore`, tutorial missions and explanations |

Cross-cutting systems already existed: the `SimulationClock` and
`SimulationOrchestrator`, the `SpaceSimulationEngine`, scenario registry,
resilience/optimization/design/intelligence/agent/operations/sustainability pure
modules, storage adapters (`conflux.scenarios.v1`, `conflux.designs.v1`,
`conflux:layer-preferences:v1`, `conflux:onboarding-dismissed:v1`, tutorial
storage), onboarding, explanations, and the 3D Earth scene.

Problems with the original structure:

- Navigation grew with each feature; users had to understand the entire platform
  before choosing a starting point.
- Analysis, optimization, vulnerability discovery, and autonomy were spread
  across separate routes with different mental models.
- Explore-related features (real data, sustainability, Academy, experiments)
  had four separate primary entries.
- Simulation inspection and disruption tools competed for space with the 3D
  viewport; object inspection did not cover agents or infrastructure groups.
- Cross-environment actions were mostly links rather than context-preserving
  transitions.

## 2. New four-environment architecture

The sidebar now contains exactly four primary entries:

| Environment | Canonical route | Purpose | Contextual tools (sub-navigation) |
| --- | --- | --- | --- |
| **Simulation** | `/simulation` | Explore and manipulate the interconnected infrastructure system | 3D viewport, compact top bar, collapsible tool panel, timeline, contextual inspector |
| **Engineering** | `/engineering` | Design, configure, optimize, and operate space infrastructure | `?tool=designer` Infrastructure Designer · `?tool=planner` Mission and Operations Planner · `?tool=optimization` Optimization Laboratory |
| **Intelligence** | `/intelligence` | Understand behavior, find vulnerabilities, evaluate automated decisions | `?section=analysis` System Analysis · `?section=resilience` Resilience and Risk · `?section=autonomy` Autonomous Systems |
| **Explore** | `/explore` | Connect real-world space infrastructure with sustainability and learning | `?section=real-world` Real-World Space · `?section=sustainability` Space Sustainability · `?section=academy` Academy and Experiments (`&view=experiments`) |

The root route `/` is now a unified landing screen instead of a redirect to
`/simulation`.

### Navigation hierarchy

1. **Primary navigation (sidebar / mobile drawer)**: the four environments only.
   Active state is resolved by `environmentForPathname(pathname, workspaceMode)`
   in `lib/navigation/environments.ts`, including legacy routes.
2. **Contextual sub-navigation (`EnvironmentSubNav`)**: one compact horizontal
   bar at the top of Engineering, Intelligence, and Explore. Internal tools stay
   inside their parent environment.
3. **Contextual header tools**: "What am I looking at?", welcome guide (?),
   reset camera view, and the UTC simulation clock.
4. **In-environment controls**: Simulation top bar and collapsible tool panel;
   each workspace keeps its own compact tabs/panels.

Navigation metadata is presentation-only in `lib/navigation/environments.ts` and
`lib/navigation/environmentUi.ts`. It never changes simulation state, saved
designs, saved scenarios, or tutorial progress.

### Main application landing experience

`components/landing/LandingPage.tsx` (`/`) is a starting screen, not a
dashboard. It contains:

- A concise description of CONFLUX and primary CTA **Open Simulation**.
- **Start Building** and **Visit Academy** secondary entries.
- A compact **Continue your work** card: active scenario name, status, simulated
  time, satellite/link counts, resume simulation link, last canonical
  environment, saved design/scenario counts, and Academy mission progress.
- Four environment overview cards with Simulation marked as central.
- A small selection of recommended guided experiments that load their real
  registered scenario and route to Simulation or the appropriate engineering /
  intelligence tool.
- A concise Academy entry.

Recent work is stored separately in `conflux.recent-work.v1` (see §6).

## 3. Complete feature migration mapping

| Feature / capability | Original location | New location | Components / services reused | Integration notes |
| --- | --- | --- | --- | --- |
| 3D Earth, satellites, ground stations, links, layers | `/simulation` | `/simulation` | `SimulationViewport`, `EarthScene`, `LayerControls` | Layers remain presentation-only; viewport now takes more of the screen because the tool panel is collapsible |
| Simulation clock, speed, step, pause/reset | `/simulation` lower controls | Simulation top bar | `SimulationControls`, `useSimulationClock`, `SimulationStore` | Existing `simulation-controls` tutorial target preserved in the top bar |
| Scenario selection and objectives/timeline | `/simulation` inspector + `ScenarioPanel` | Simulation tool panel (Scenario controls) + scenario selector in inspector | `ScenarioPanel`, `ScenarioTimeline`, scenario registry | No duplicate copies of scenario state; working scenario behavior preserved |
| Satellite / ground-station management | `/simulation` Manage tab | `/simulation` inspector Manage tab and tool panel shortcut | `SatelliteManager`, `GroundStationManager`, `SimulationStore` | Existing CRUD events unchanged |
| Disruptions, event history, before/after analysis | `/simulation` inspector (always visible) | Simulation tool panel | `DisruptionPanel`, `EventHistory`, `DisruptionAnalysis` | Removes permanent density from the inspector; all real events unchanged |
| Infrastructure inspection (satellite, ground station, link) | `/simulation` Inspect tab | `/simulation` Inspect tab | `SatelliteInspector`, `GroundStationInspector`, `LinkInspector` | Added explicit Overview / Technical details / Actions labels; link inspector omits orbital data |
| Autonomous agent contextual inspection | `/autonomy` only | `/simulation` Inspect tab when an agent is selected, plus `/autonomy` workspace | `AgentInspector`, `useAutonomyStore`, `agentUi` | Pause/resume and "Inspect decisions"/"Open Autonomous Systems" use real store actions; runtime can be initialized in place |
| Infrastructure group inspection (orbital plane) | Not available as an inspector | `/simulation` Inspect tab → Infrastructure groups | `GroupInspector`, `useOrbitalPlaneGroups`, `getCircularOrbitPlaneKey` | Groups derived from live circular orbits, not stored separately; member satellite selection uses shared selection |
| Related assigned agents | Only in `/autonomy` panels | Satellite/station inspector Relationships row + Group inspector | `useAutonomyStore` snapshot | Read-only list with selection handoff to `AgentInspector` |
| Engineering Design Laboratory (objectives, builder, placement, orbit editor, validation, isolated evaluation, challenges, reports, comparison, optimizer proposal) | `/design` | `/engineering?tool=designer` (legacy `/design` wrapper) | Existing `DesignLaboratory` and design engines/workers/store | Still isolated from active simulation; "Operate saved design" continues to use `/operations` compatibility route |
| Mission and Operations Planner (missions, schedule, assets, maintenance, resources, decision support, analytics, challenges) | `/operations` | `/engineering?tool=planner` (legacy `/operations` wrapper) | Existing `OperationsWorkspace` and operations stores/engines | Uses the same active simulation runtime and clock |
| Optimization Laboratory (constraints, optimizer, design comparison, cost-performance tradeoffs) | `/analytics` Optimization group | `/engineering?tool=optimization` (legacy `/analytics` in optimization mode) | `ResilienceWorkspace lockedGroup="optimization"`, `OptimizationPanel`, `CustomDesignPanel`, `ComparisonPanel` | Shares `analyticsStore` optimizer/design results with analysis; `lockedGroup` hides the internal workspace switch in Engineering |
| Infrastructure Intelligence (overview, dependencies, vulnerabilities, stress testing, topology, recommendations) | `/intelligence` | `/intelligence?section=analysis` | Existing `IntelligenceWorkspace` panels and pure `lib/simulation/intelligence/**` | Still deterministic snapshot analysis; jump-to-Simulation added from overview, dependencies, vulnerabilities, and topology |
| Resilience metrics, bottlenecks, coverage, time series, scenario comparison, sustainability signals, explainable vulnerability reports | `/analytics` Analysis group | `/intelligence?section=resilience` (legacy `/analytics` compatibility) | `ResilienceWorkspace lockedGroup="analysis"` | Preserves all analysis tabs, weights, coverage settings, and `analyticsStore`; the legacy `/analytics` route still exposes the internal Analysis/Optimization switch for existing deep links and Academy missions |
| Autonomous Systems (agents, assignments, objectives, policies, communication, task allocation, approvals, decision history, policy/strategy comparison, experiments, tutorial) | `/autonomy` | `/intelligence?section=autonomy` (legacy `/autonomy` wrapper) | Existing `AutonomyWorkspace`, `useAutonomyStore`, `lib/agents/**` | All autonomy levels, human approvals, pause/disable/override controls, and audit history preserved |
| Real-World Space (catalog, SGP4 tracking, passes, orbital analytics, provenance/freshness, comparison, Digital Twin, experiments, intro) | `/real-world` | `/explore?section=real-world` (legacy `/real-world` wrapper) | Existing `RealWorldWorkspace`, `useRealWorldStore`, `lib/real-world/**` | Real records stay clearly separated from ASSUMED Digital Twin parameters |
| Digital Twin → shared Simulation handoff | None (twin was isolated with no simulation entry) | `DigitalTwinPanel` → **Open in Simulation** | `configurationFromRuntimeState`, `useSimulationStore.loadWorkingScenario` | Opens a separate working scenario labeled SIMULATED from real geometry; catalog, saved designs, and saved scenarios unchanged |
| Space Sustainability (environment, conjunction screening, avoidance laboratory, debris experiments, long-term model, challenge) | `/sustainability` | `/explore?section=sustainability` (legacy `/sustainability` wrapper) | Existing `SustainabilityWorkspace`, `useSustainabilityStore`, `lib/sustainability/**` | Scientific limitations and uncertainty disclosures unchanged |
| CONFLUX Academy (missions, progress, concepts, explanations) | `/academy` | `/explore?section=academy` (legacy `/academy` wrapper) | `AcademyCatalog`, `TutorialOverlay`, `TutorialProvider`, `TutorialStore` | Onboarding **Start Learning** starts the first mission; tutorial steps that referenced removed sidebar links now target the Intelligence sub-navigation and existing analytics tabs |
| Guided experiments catalog | `/experiments` | `/explore?section=academy&view=experiments` (legacy `/experiments` wrapper) | `ExperimentCatalog`, `ExperimentRibbon`, `guidedExperiments` | Experiment start still uses the real scenario registry and existing routes where required |
| Onboarding | Floating welcome guide with Academy / sample experiment / independent exploration | Floating welcome guide with **Start Learning**, **Explore a Simulation**, **Start Building**, plus **Skip for now** | `OnboardingDialog`, `useAcademyLauncher`, scenario and design stores | Skippable; reopen from the header ? button; dismissal key and auto-open behavior preserved |
| "What am I looking at?" help | Route-specific defaults | Added defaults for `/engineering`, `/intelligence`, `/explore`, and new workspace contexts | Existing explanation registry and `WhatAmILookingAt` | Existing `/analytics`, `/academy`, `/experiments`, `/simulation` defaults preserved |

## 4. Shared state architecture

There is still one simulation runtime. Environments render existing workspaces
and read/write the existing stores; no environment keeps a private copy of the
simulation state.

| Store | Owns | Shared across environments |
| --- | --- | --- |
| `store/simulationStore.ts` | Single active `SimulationClock`, `SimulationOrchestrator`, `SpaceSimulationEngine`, active/working scenario, runtime satellites, stations, links, disruptions, events, metrics | All four environments; current scenario, time, network state, scheduled events, disruptions, and definitions remain consistent when navigating |
| `store/interfaceStore.ts` | Presentation and selection state: primary `workspaceMode`, `inspectorTab`, `selectedEntity`, `selectedAgentId`, `selectedGroupKey`, analysis highlights/preview, layer visibility, onboarding/help flags | Shared by Simulation, Engineering, Intelligence, and Explore; selecting an entity clears agent/group selection and vice versa |
| `store/analyticsStore.ts` | Analysis weights/coverage, active analytics tab, stored optimizer result, custom design, criteria toggle | Shared by Intelligence Resilience & Risk and Engineering Optimization Laboratory; results are validated against the active scenario and settings |
| `store/designStore.ts` | Saved designs/reports, current draft, evaluation report, challenge evaluations, optimizer proposal | Engineering Infrastructure Designer, plus saved-design comparison and "Operate saved design" handoff |
| `store/operationsStore.ts` | Operations run, missions, schedule, assets, maintenance, resources, interventions | Engineering Mission and Operations Planner; active simulation integration unchanged |
| `store/autonomyStore.ts` | Agent runtime snapshot (active simulation, isolated Digital Twin, isolated policy comparison), selection, approvals, comparisons, activity | Intelligence Autonomous Systems and Simulation `AgentInspector`; runtime ticker continues while visiting Simulation |
| `store/realWorldStore.ts` | Catalog, tracking, observer passes, comparison, isolated Digital Twin snapshot/assumptions | Explore Real-World Space; Digital Twin handoff copies definitions into a working scenario without mutating real records |
| `store/sustainabilityStore.ts` | Sustainability environment, screening, avoidance/debris/long-term results | Explore Space Sustainability; cross-link integration with Explore |
| `store/scenarioStore.ts` | Saved scenarios loaded from the existing storage adapter | Simulation top bar save/load and landing recent-work/status |
| `store/tutorialStore.ts` | Tutorial progress, active mission/step, overlay visibility, session observation | Explore Academy, onboarding Start Learning, and tutorial overlay everywhere |

### Cross-environment interactions implemented

1. **Vulnerability / component → Simulation**: `primaryAffectedSelection` and
   `entitySelectionFromNodeKey` in `hooks/useInspectInSimulation.ts` pick the
   first affected node or link. Overview, Dependency Explorer, Vulnerability
   Assessment, and Topology panels select that entity in `interfaceStore` and
   navigate to `/simulation` with the Inspect tab open, preserving scenario,
   time, disruptions, and simulation state. Topology preserves its existing
   action and adds a title describing the state-preserving transition.
2. **Simulation agent → Intelligence**: `AgentInspector` can pause/resume the
   agent through `setAgentPaused` or open Autonomous Systems on Decisions/Network
   with the same agent selected.
3. **Digital Twin → Simulation**: `DigitalTwinPanel` creates a working scenario
   from the twin snapshot using `configurationFromRuntimeState`, labels it
   SIMULATED from real geometry, selects the first satellite, and routes to
   `/simulation`. Real-world catalog records and saved data are untouched.
4. **Engineering results → Simulation**: existing optimizer/design handoff
   (`OptimizationPanel`, `UseAnalyticsVisuals`, `ScenarioPanel`, design
   "Operate saved design") continues to load a working scenario or route into
   the existing operation workflow.
5. **Academy → tools**: Academy missions and experiments continue to drive the
   real tools; mission 4 now opens Intelligence → Resilience and Risk, and
   mission 5 can use Engineering → Optimization Laboratory or the legacy
   Analysis/Optimization switch. Step completion conditions that referenced the
   removed sidebar links were updated, while existing legacy-route test flows
   still pass.

## 5. Contextual inspector architecture

The Simulation Inspect tab is the shared contextual inspector. Sections appear
only when meaningful for the selected object:

| Selected object | Inspector | Overview | Technical details | Relationships | Actions |
| --- | --- | --- | --- | --- | --- |
| Satellite | `SatelliteInspector` | Name, ID, category, status, altitude, period, inclination, active links, connectivity | Orbit/position/editing collapsible (orbital elements, ECI coordinates, orbit editor) | Power & connections collapsible (battery, incident links) + assigned agents row | Disable/enable/power restoration using real simulation events |
| Ground station | `GroundStationInspector` | Name, region, status, lat/lon, active links, capacity | Station details & links collapsible and edit/remove collapsible | Visible satellites and active links | Disable/enable station via real events; edit/remove through existing manager |
| Communication link | `LinkInspector` | Link type, ID, status, endpoints, type | Link details collapsible (demand, remaining capacity, distance, elevation, latency, failure record) — no orbital parameters | Endpoints shown in overview; related agents row when applicable | Fail/restore link when geometrically/operationally valid |
| Autonomous agent | `AgentInspector` | Name, type, assignment, lifecycle state, pause state, autonomy level, current task, decisions/actions counts | Policy, constraints, capabilities, state reason, IDs, objectives (collapsible) | Assigned infrastructure focus, communication peers, assigned tasks, recent decisions, pending approvals | Pause/resume agent, open decisions, open Autonomous Systems (all real existing functionality) |
| Orbital-plane group | `GroupInspector` | Group label, satellite count, online/offline counts | Semi-major axis, inclination, RAAN, geometry (derived from live orbits) | Member satellites list, assigned agents | Inspect first satellite, open Network inspector, open System Analysis |

Agent selection is shared presentation state: `interfaceStore` holds the
Simulation selection and syncs the agent to `useAutonomyStore`. `AgentInspector`
works when the autonomy runtime is active; if it is not initialized, it offers
**Initialize agents** (which calls the existing runtime initialization) or a
link to Autonomous Systems. Existing satellite/station/link inspectors keep
their existing real event actions.

## 6. Data migration and compatibility decisions

### Existing persistence is preserved

No existing storage key or schema was renamed or rewritten:

- `conflux.scenarios.v1` — saved scenario definitions.
- `conflux.designs.v1` — saved engineering designs and reports.
- `conflux:layer-preferences:v1` — visualization layer preferences.
- `conflux:onboarding-dismissed:v1` — first-time guide dismissal.
- Tutorial progress storage — unchanged.
- Real-world intro key — unchanged.

Navigation and route changes never clear or migrate these keys. Existing saved
designs, scenarios, tutorial progress, and layer preferences remain accessible.
Compatibility tests confirm recent-work recording does not modify other keys.

### New recent-work store

`lib/storage/recentWorkStorage.ts` adds a separate versioned envelope under
`conflux.recent-work.v1`:

```json
{ "version": 1, "environment": "explore", "path": "/explore", "visitedAtIso": "2026-12-25T00:00:00.000Z" }
```

- Only canonical environment paths (`/simulation`, `/engineering`,
  `/intelligence`, `/explore`) and valid environment ids are accepted.
- Corrupt JSON, foreign version numbers, invalid paths, or invalid timestamps
  return the empty fallback and are ignored (not silently rewritten).
- Recording recent work is best-effort convenience state; failures do not break
  navigation or any other storage.
- `AppShell` records the active canonical environment when the pathname/mode
  resolves to one; the landing page reads it for the resume card.

### Simulation save/load

`components/simulation/SimulationTopBar.tsx` uses the existing saved-scenario
schema and store:

- **Save** builds a `SavedScenario` from the current initial definitions using
  `savedScenarioFromSimulation` and persists it through
  `useScenarioStore.saveScenario` (`conflux.scenarios.v1`).
- **Load** converts a saved scenario with `configurationFromSavedScenario` and
  opens it as an editable working scenario with `loadWorkingScenario`; the
  active clock resets as with any working-scenario load, and a confirmation
  appears before replacing an existing working scenario.
- Limitation: `SavedScenario` stores initial satellite/ground-station
  definitions only (existing schema). Demand overrides, inter-satellite link
  setting, and budget are not part of that schema, so a loaded saved scenario
  uses default network/budget settings. Upgrading the schema was avoided to
  keep existing data compatible.

### Legacy route compatibility wrappers

All previous routes remain valid entry points so deep links, guided
experiments, tutorial flows, and saved links do not break:

| Legacy route | Renders | Canonical replacement |
| --- | --- | --- |
| `/design` | `EngineeringEnvironment initialTool="designer"` | `/engineering?tool=designer` |
| `/operations` | `EngineeringEnvironment initialTool="planner"` | `/engineering?tool=planner` |
| `/analytics` | `ResilienceWorkspace` directly (Analysis/Optimization switch, tutorial route compatibility) | `/intelligence?section=resilience` for analysis; `/engineering?tool=optimization` for optimization |
| `/autonomy` | `IntelligenceEnvironment initialSection="autonomy"` | `/intelligence?section=autonomy` |
| `/intelligence` | `IntelligenceEnvironment` reading `?section=` | `/intelligence` |
| `/real-world` | `ExploreEnvironment initialSection="real-world"` | `/explore?section=real-world` |
| `/sustainability` | `ExploreEnvironment initialSection="sustainability"` | `/explore?section=sustainability` |
| `/academy` | `ExploreEnvironment initialSection="academy"` | `/explore?section=academy` |
| `/experiments` | `ExploreEnvironment` academy/experiments view | `/explore?section=academy&view=experiments` |

Legacy links inside older components continue to work through these wrappers.
Active sidebar state maps legacy routes to the correct environment;
`/analytics` maps to Engineering when `workspaceMode === "optimization"` and
Intelligence otherwise.

No legacy route was removed. The previous flat sidebar entries were removed
because they were duplicated top-level navigation; their destinations are all
reachable through the four environments and contextual sub-navigation.

## 7. Simulation interface and UX consolidation

- **Top bar (`SimulationTopBar`)**: scenario name, running/paused/standby and
  Working badges, transport/step/speed controls (`SimulationControls`), elapsed
  and UTC time on desktop, Save, Load saved scenario, and Tools toggle. The
  header's duplicate simulation status pill was removed.
- **Viewport**: remains the dominant area. On desktop it fills the remaining
  height/width; on smaller screens it keeps a fixed viewport height and panels
  stack below. The tool panel is an overlay drawer, closed by default, so it
  does not permanently consume viewport space.
- **Tool panel (`SimulationToolPanel`)**: collapsible layer checklist (embedded
  `LayerControls`, presentation only), infrastructure-list shortcuts, simulation
  settings/reference, ScenarioPanel, DisruptionPanel, EventHistory, and
  DisruptionAnalysis. When open, the viewport's floating Layers button is hidden
  to avoid duplicate controls.
- **Contextual inspector**: retains the Scenario selector and Inspect/Manage/
  Network tabs. Inspect now centers on the selected object, with separate
  Infrastructure groups and Autonomous agents collapsibles; Scenario/Disruption
  panels moved to the tool panel to reduce default density.
- **Responsive behavior**: primary sidebar is persistent on desktop and a
  drawer on smaller screens; environment sub-navigation scrolls horizontally;
  all panels use existing `min-w-0`/`max-w` and wrapping patterns to avoid
  horizontal overflow. The landing grid collapses from four columns to two to
  one. No desktop layout was scaled down for mobile.

### Empty states and progressive disclosure

- Simulation Inspect shows a concise empty state with instructions when nothing
  is selected; groups with no members and agents with no runtime show
  explanatory empty states with real actions.
- Engineering, Intelligence, and Explore each present one active tool at a time
  with a concise sub-navigation; detailed technical data lives in collapsibles.
- Landing and environment descriptions use concise copy rather than long
  paragraphs; advanced model assumptions remain available in existing
  collapsibles, explanations, and docs.
- Onboarding offers three immediate paths and can be skipped; help remains
  available from the `?` header button.

## 8. Known limitations and verification notes

- Browser/visual verification was not run in the implementation environment;
  responsive behavior and aesthetics still need a manual desktop/tablet/mobile
  visual check.
- Live CelesTrak network retrieval remains unverified here; existing fallback
  and provenance behavior is unchanged.
- `SavedScenario` storage does not include demand, inter-satellite link, or
  budget fields; save/load uses the existing schema and defaults for those.
- Digital Twin → Simulation copies the twin's current definitions into a
  working scenario and does not copy isolated twin event history or clock
  position; the twin remains available separately.
- `AgentInspector` actions run against the active-simulation runtime. If the
  autonomy runtime has not been initialized in the current session, the
  inspector offers an explicit initialization action or a link to Autonomous
  Systems rather than silently starting background behavior.
- The legacy `/analytics` route remains a direct `ResilienceWorkspace` render
  so existing tutorials and tests keep working; new navigation reaches the same
  analysis through Intelligence → Resilience and Risk and optimization through
  Engineering → Optimization Laboratory.

# Space Sustainability, Orbital Debris, and Conjunction Analysis (Phase 13)

Phase 13 adds a dedicated **Space Sustainability** workspace at
`/sustainability`. It lets learners explore Earth's orbital environment with
real catalog objects and clearly labeled hypothetical objects, calculate
orbital population and density, run deterministic **geometric conjunction
screening**, inspect close approaches, test isolated hypothetical avoidance
maneuvers, generate seeded hypothetical debris, model long-term population
scenarios, compare mitigation policies, and complete the **Clean Up Earth's
Orbit** engineering challenge.

The workspace is an educational analytical and simulation system. It is **not**
an operational conjunction-assessment, collision-warning, maneuver-planning,
or debris-removal system.

## 1. Non-negotiable boundaries

- Existing Phase 12 SGP4 (`satellite.js` behind `SGP4Propagator`) is reused for
  real catalog objects. No second SGP4 implementation exists.
- Hypothetical satellites, generated fragments, and post-maneuver trajectories
  use the elliptic two-body Kepler propagator added in
  `lib/simulation/space/twoBodyKepler.ts` (an extension of the Phase 2 orbital
  mechanics model, documented below).
- Real catalog records are referenced read-only and are never mutated by
  selection, screening, maneuvers, debris, or scenarios.
- Hypothetical and debris objects live in isolated state and never appear in
  the real-world catalog.
- Public GP data has no covariance/uncertainty, so the workspace **never**
  calculates or displays a collision probability and never labels a geometric
  close approach as a confirmed collision risk. Records are marked
  `operationalAssessment: false`, `uncertaintyAvailable: false`,
  `collisionProbability: null`, and `calculationLabel:
  "geometric-conjunction-screening"`.
- Data labels stay visible: `REAL DATA` for sourced elements,
  `CALCULATED` for propagation/density/screening/maneuver geometry, `SIMULATED`
  for hypothetical objects, fragments, maneuvers, scenarios, and
  `ASSUMED` for user inputs and propellant/removal assumptions.
- Cached or bundled data is never presented as live. Live CelesTrak network
  retrieval could not be verified in the development environment; adapters are
  tested with injected responses and failure falls back to labeled cached or
  bundled data.

## 2. Orbital object classification and catalog extension

Types are in `types/sustainability.ts` and `types/realWorld.ts`.

### Object categories

`OrbitalObject.objectCategory` supports:

- `active-satellite`
- `inactive-satellite`
- `rocket-body`
- `cataloged-debris`
- `other-object`
- `hypothetical-satellite`
- `hypothetical-fragment`

Real catalog categories `RealSatelliteCategory` were extended with
`cataloged-debris`, `rocket-body`, `inactive-satellite`, and `other-object`.
Classification and operational status are assigned only from named source
metadata (for example a CelesTrak GP group classification or a user TLE-import
classification assumption). Operational status is **never inferred from
orbital elements**. Objects with unknown physical properties keep `null`
mass/dimensions/cross-section; nothing is estimated to fill missing catalog
fields.

Each object preserves: id, name, international designator, NORAD id where
available, category, orbital elements (real objects) or initial state
(hypotheticals/fragments), source epoch, source/provenance, retrieval
timestamp, freshness, propagation status, validation status, physical
properties, and origin (`real-catalog` or `hypothetical`).

### Data sources

| Source | Classification support | Notes |
| --- | --- | --- |
| CelesTrak GP/OMM (`GROUP=` queries) | `active`, `debris`, `rocket-bodies`, `cosmos-2251-debris`, `iridium-33-debris`, `fengyun-1c-debris` | Group name is recorded as the classification source. Server route caps group responses at 300 records and adds an explicit sampled-dataset warning. |
| Space-Track GP | Existing optional adapter | Requires server-only credentials (`SPACETRACK_USERNAME` / `SPACETRACK_PASSWORD`). Group queries are CelesTrak-only. |
| Bundled offline snapshot | 20 curated objects | Fixed sample data, labeled not live. It does **not** contain debris or rocket-body groups. |
| Local TLE import | User selects a category assumption | Clearly labeled as a user-import classification assumption, not source-verified status. |

`app/api/real-world/catalog/route.ts` accepts the six whitelisted groups only
for `source=celestrak`; unsupported groups or non-CelesTrak group requests
return HTTP 400. Client loading is in `store/sustainabilityStore.ts`, reusing
Phase 12 ingestion/API and adopting an already loaded Real-World Space catalog
when no group is requested.

## 3. Environment, regions, and density

### Regions (exploration bands only)

Defined in `lib/sustainability/environment/OrbitalRegions.ts`:

- **LEO**: apogee altitude ≤ 2,000 km (non-elliptical geometry).
- **GEO belt**: mean altitude 35,586–35,986 km (35,786 ± 200 km).
- **MEO**: apogee below 35,586 km after LEO/GEO checks.
- **High / HEO**: eccentricity ≥ 0.25, apogee–perigee spread > 5,000 km, or
  mean geometry above the GEO belt.
- **Unclassified**: missing or unusable derived geometry.

Regions are altitude-based exploration bands, not uniform physical
environments and not collision-risk classes. Eccentric objects cross several
bands during an orbit.

### Density definition

Density is a transparent **object count per modeled mean-altitude shell
volume**:

- Mean orbital altitude = `semiMajorAxis − 6,371 km`.
- Shell volume = 4π × outer radius³ ÷ 3 − 4π × inner radius³ ÷ 3, where outer
  radius = R + outer altitude, inner radius = R + inner altitude, and
  R = 6,371 km.
- Density = objects in shell ÷ shell volume × 10⁶, reported as objects per
  million km³.
- Altitude shells: 0–500, 500–1,000, 1,000–1,500, 1,500–2,000, 2,000–5,000,
  5,000–10,000, 10,000–20,000, 20,000–35,786, GEO belt 35,786–35,986, and
  above GEO 35,986–1,000,000 km (mean altitude beyond the last shell is
  assigned to the last shell).
- Inclination bands are 15° wide; altitude × inclination cells count actual
  selected objects.
- Eccentric objects count in the shell of their mean altitude, not by time
  spent at each radius.
- Density is **not** spatial flux, particle density, or collision probability.
  The 3D scene may cap markers (70) and trajectories (10) for performance;
  counts and density always use the full filtered object set, and a note states
  when a loaded catalog is sampled.

`summarizeOrbitalEnvironment` and `buildPopulationCountsFromObjects` use only
selected loaded objects; unclassified objects are excluded from baseline
counts and reported.

## 4. Propagation and coordinate frames

`lib/sustainability/propagation/ObjectPropagation.ts`:

- **Real catalog objects** use the existing Phase 12 `SGP4Propagator`
  (`satellite.js`) at the requested Unix time. SGP4 propagation warnings and
  the 30-day refusal limit apply. Output is TEME converted to CONFLUX ECI
  meters/meters-per-second using existing `temeKmToMeters` and velocity
  transforms. TEME is treated as CONFLUX ECI without a TEME→J2000/GCRF
  rotation, matching Phase 12.
- **Hypothetical objects, generated fragments, and post-maneuver states** use
  `keplerianToStateVector`/`propagateTwoBodyOrbit` from
  `lib/simulation/space/twoBodyKepler.ts`: elliptic two-body Kepler propagation
  with `μ = 3.986004418×10¹⁴ m³/s²` and the mean Earth radius 6,371 km.
  Eccentric anomaly is solved with Newton iteration (50 iterations, tolerance
  1e-14); there is no J2, drag, solar radiation pressure, third-body, or
  relativity.
- Unavailable propagation (`validationStatus = "invalid"` or propagation
  failure) is reported; screening excludes failed objects with warnings.
- **Time system:** Unix seconds in UTC; positions are evaluated in the common
  ECI frame at identical times for both objects. Distances are meters unless a
  label states kilometers. Speeds are meters/second internally.

## 5. Conjunction screening methodology

Files: `lib/sustainability/conjunction/{CandidateFiltering,ClosestApproach,
RelativeMotion,ConjunctionRecord,ConjunctionScreening,SeparationSeries}.ts`.

### Candidate filtering (broad phase)

Before sampling, each object's orbital radial interval `[perigee radius −
guard, apogee radius + guard]` is derived from its current osculating geometry
(`orbitalRadialInterval`). A conservative **100 km radial guard margin** is
added. Pairs whose radial intervals do not overlap within the configured
threshold plus guard are eliminated. This assumes the threshold is small
relative to orbital radii and that radial bounds cover the interval; it is
conservative (it can retain extra pairs) but is not a proof of no encounter
under unmodeled perturbations. Pairs are generated deterministically
(lexicographic canonical pair key) and capped by the configured `maxPairs`
(default 500, maximum 2,000); truncation is reported. This avoids all-pairs
propagation for large selections.

### Pipeline

1. Validate request: ≥2 distinct objects, finite start/end with end > start,
   interval ≤ 7 days, threshold > 0 and ≤ 50,000 km, step 1–3,600 s,
   `maxPairs` 1–2,000, `maxSamplePointsPerPair` 3–200,000 (default 20,000).
2. Order selected objects by id; propagate each at the screening start; exclude
   objects with unavailable propagation and record warnings.
3. Generate candidate pairs using radial broad phase; cap if needed.
4. For each candidate pair, sample both propagators at
   `start + i·step` and include `end` if needed. Reject failed samples from
   minima; record propagation validity.
5. Find local minima of scalar separation within each run of valid samples
   (including run endpoints, because a minimum may occur next to a failure or
   at the interval boundary).
6. Refine each local minimum with a bounded **golden-section search** over the
   neighbouring sample bracket (64 iterations, time tolerance 1e-3 s),
   evaluating the same propagators at trial times. At most one candidate per
   local minimum; records within the threshold are kept, deduplicated by
   deterministic id (lowest separation wins), and sorted by separation, time,
   then id.
7. Compute miss distance (Euclidean norm of relative position), relative
   velocity (norm of relative velocity), both ECI state vectors and the
   relative vectors at closest approach, source epochs, freshness, and
   propagation validity.

`screenConjunctions` runs in batches and yields to the event loop every 4
pairs, reports progress, and supports cancellation (`isCancelled`). Cancelled
results are clearly marked incomplete. `screenConjunctionsSync` exists for
tests and small jobs and returns the same deterministic result. Identical
requests and objects produce identical records; a supplied
`computedAtUnixSeconds` (or the start time) is recorded explicitly.

### Record fields and limits

Every `ConjunctionRecord` contains event id, canonical first/second object
details (id, name, category, origin, NORAD, source epoch, freshness,
propagation/validation status), closest-approach time, minimum separation,
relative speed, both ECI states and relative vectors, screening interval,
threshold, sample step, source epochs, freshness, propagation validity,
`calculationLabel: "geometric-conjunction-screening"`,
`operationalAssessment: false`, `uncertaintyAvailable: false`,
`collisionProbability: null`, and limitations.

**Why this is not operational collision assessment:** operational conjunction
assessment requires timely tracking, orbit determination with covariance,
uncertainty propagation, probability of collision, object size/shape, and
certified processes. Public GP elements provide none of the covariance
information, and this screening uses a coarse sample + local refinement with
SGP4 or two-body models. It identifies *geometric close approaches under the
model*, not collision risk.

### Separation series and inspector

`computeSeparationSeries` samples propagated positions over a window centered
on closest approach (default half-span: clamp(interval/8, 300 s, 1,800 s);
5–501 points) and always includes the closest-approach time. The chart uses
these calculated distances only. `ConjunctionPanel` shows a local relative
encounter projection derived from the relative position/velocity vectors and
three explanation levels (Foundational, Intermediate, Advanced), plus the
latest generated JSON screening report (`schemaVersion: 1`, report type
"CONFLUX geometric conjunction screening", method, broad-phase assumptions,
limitations, no collision probabilities).

## 6. Collision Avoidance Laboratory

Files: `lib/sustainability/avoidance/{ManeuverModel,ManeuverPlanner,
ManeuverEvaluator,TrajectoryComparison}.ts`.

### Maneuver model

Two simplified maneuver definitions are supported for an isolated evaluation:

1. **Impulsive RTN Δv** (`along-track`, `radial`, `cross-track`,
   `combined-rtn`): at the maneuver time, the object's current state is
   propagated, local orthonormal radial/along-track/normal unit vectors are
   computed, and the velocity is changed by
   Δv = Δv<sub>R</sub>r̂ + Δv<sub>T</sub>t̂ + Δv<sub>N</sub>n̂. The post-burn Cartesian state is converted
   to an elliptic two-body orbit and propagated with the two-body Kepler model.
2. **Element adjustment**: at the maneuver time, the osculating semi-major
   axis/eccentricity/inclination are changed instantaneously and converted back
   to a Cartesian state. This produces a real velocity change but is explicitly
   a simplified element edit, not a finite-thrust transfer or operational
   maneuver plan.

Validation checks: target belongs to the selected conjunction, maneuver time
is within the screening interval and at or before the original closest
approach, Δv magnitude > 0 and ≤ 1,000 m/s (zero for element adjustment),
element changes zero for RTN types, at least one nonzero element change for
element adjustment, wet mass 1–1,000,000 kg, Isp 1–1,000 s, optional
operational Δv budget ≥ 0. Unsupported types and post-perigee/sub-surface
results fail safely as rejected evaluations.

### Evaluation and tradeoffs

`evaluateManeuver` never mutates the original object or catalog record
(`catalogModified: false`). It samples the original object (real: SGP4) and the
two-body post-maneuver trajectory over the same post-burn comparison interval
(up to the conjunction screening end), recalculates:
original screening closest approach, baseline closest approach on the same
comparison interval, modified closest approach, miss-distance change, relative
velocity change, burn-state before/after, Δv vector, approximate Δv magnitude,
maneuver time, assumed propellant mass (rocket equation from user-supplied
ASSUMED wet mass and Isp), optional operational Δv budget remaining/within
budget, osculating orbit changes (semi-major axis, period, eccentricity,
inclination) and a single-snapshot geometric global ground-coverage fraction
before/after using the existing 30° grid, ≥10° elevation coverage model. That
coverage measure is not availability or mission capacity. The evaluator warns
that original real objects use SGP4 while post-maneuver states use two-body
propagation, so model differences also contribute to the change.

Saved proposals are browser-session isolated and never applied to real
catalog records or saved designs. The Avoidance Laboratory panel supports
evaluate, save, discard, reload saved proposals, and delete. Operations
Control shows the latest evaluation beside the active operational budget
constraints in its Resources tab, with an explicit note that resource units
are separate and nothing is booked automatically.

## 7. Debris generation and bounded cascading

Files: `lib/sustainability/debris/{FragmentationModel,DebrisGeneration,
DebrisPropagation,DebrisRegistry,DebrisCascade,DebrisImpact}.ts`.

### Fragmentation model (educational, not calibrated)

- Supported event types: `satellite-breakup`, `rocket-body-fragmentation`,
  `collision-generated`, `deliberate-release`. All are hypothetical; generated
  events have `isHistoricalEvent: false`, `label: "SIMULATED"`, and provenance
  naming the model.
- Parent state is propagated to the event time using its real propagator.
- All fragments start at the parent position at the event time. Each receives
  an impulsive velocity perturbation in the parent's local RTN frame using
  seeded `createSeededRandom` (mulberry32, `seed >>> 0`):
  - along-track uniform between −spread and +spread;
  - radial and cross-track uniform between −0.4 × spread and +0.4 × spread for
    breakups and collisions, and between −0.1 × spread and +0.1 × spread for
    deliberate release.
- Fragments whose two-body orbit is not elliptic or whose perigee is below
  100 km (modeled reentry threshold) are discarded and counted.
- Size class is an illustrative deterministic distribution (15% large, 35%
  medium, 50% small), not measured. Mass is only set when the user supplies an
  explicit scenario mass; otherwise `massKg` is null.
- Each fragment has a unique id `frag-<eventId>-<index>`, parent event id,
  creation time, initial position/velocity, size class, propagation method
  `two-body-kepler-state`, provenance `SIMULATED`, and Δv vector. Event ids are
  deterministic from event type, parent, creation time, and seed. Identical
  inputs produce identical events.
- Fragment orbital objects (`fragmentToOrbitalObject`) are isolated:
  `origin: "hypothetical"`, `objectCategory: "hypothetical-fragment"`,
  `realRecord: null`, parent event id and simulated provenance preserved. They
  propagate dynamically with the elliptic two-body Kepler model (not floating
  in place).

### Cascade and impact

- `DebrisImpact` calculates local population change, modeled region density
  using the same region volume definition, total possible pair counts,
  broad-phase candidate pairs, and new geometric close approaches between
  fragments and existing base targets over a bounded screening window
  (default 6 h, 50 km threshold, 60 s step, up to 300 fragment-target pairs).
  Screening uses the same geometric pipeline; no collision probability is
  produced.
- `DebrisCascade` is disabled by default and bounded by
  `maxGenerations` (1–3), `maxTotalFragments` (≤5,000), screening window
  (≤7 days), threshold, sample step, collision radius (ASSUMED effective size,
  default 50 m), fragments per modeled collision (1–200), and velocity spread.
  It screens **only fragment-versus-base-object encounters** (not
  fragment-fragment) and creates a secondary event only when an actual modeled
  encounter has separation at or below the collision radius. No arbitrary
  explosion chains are generated. Cascades are clearly labeled `SIMULATED` and
  inaccessible from real catalog records.

## 8. Long-term sustainability model

Files: `lib/sustainability/sustainability/{SustainabilityScenario,
PopulationEvolution,SustainabilityMetrics,ScenarioComparison,MitigationModel,
CleanupChallenge}.ts`.

### Model scope

A deterministic **annual mean-field accounting model** of region object
counts. Each simulated year:

1. Deploy new active satellites (deployment rate × regional altitude
   distribution).
2. Retire a fraction of active satellites; non-compliant retired objects become
   inactive/derelict; compliant retired objects are removed after the disposal
   delay (whole years, queued by year).
3. Process scheduled disposal removals.
4. Apply natural decay to inactive satellites, rocket bodies, debris and other
   objects using annual fraction `1 / naturalLifetimeYears` per region (capped
   at 1).
5. Generate modeled debris fragments (scenario input fragments/year and debris
   event rate) distributed by region.
6. Run hypothetical active debris removal: removals per year × success
   fraction, starting after the mission lead time, removing debris/derelict
   objects in the target region (or all regions), capped by available objects,
   at the scenario resource cost per removal (relative resource units).

Year 0 records the starting population; years 1..duration record each
simulated year. Counts are weighted/floating expected values, not integers.

### Scenario inputs (ASSUMED, not predictions)

Editable variables: duration (whole years, within validated bounds), starting
population baseline (loaded catalog counts or labeled hypothetical baseline),
deployment per year, altitude distribution (must sum to 1), annual retirement
fraction from 0 to 1, disposal compliance from 0 to 1, disposal delay in whole years,
debris fragments/year and debris-generating events/year, region natural
lifetimes (>0), active removal enabled/rate/lead time (whole years)/success
fraction/resource cost per object/target region, and notes. Invalid inputs are
rejected with explicit errors, never silently clamped.

### Policies A–D

Preset definitions in `SustainabilityPolicyDefinitions`:

- **A — Unrestricted growth:** 180 deployments/year, 6% retirement, 10%
  disposal compliance, 5-year delay, 12 fragments/year from 3 events/year, no
  removal.
- **B — Responsible deployment:** 120 deployments/year, 8% retirement, 90%
  compliance, 2-year delay, 4 fragments/year from 1 event/year, no removal.
- **C — Active debris mitigation:** B assumptions plus active removal of up to
  20 objects/year in LEO after a 2-year lead time, 80% success fraction, 35
  relative resource units per successful removal.
- **D — High-density environment:** 320 deployments/year, 5% retirement, 25%
  compliance, 4-year delay, 25 fragments/year from 6 events/year, 82% of
  deployments in LEO, no removal.

These are illustrative policies, not forecasts. Comparisons use
`compareSustainabilityRuns`, which reports transparent metric components side
by side (with per-metric lowest/best where meaningful) and **no composite
sustainability score or overall winner**.

### Metrics and definitions

Every metric carries id, label, value (or null), unit, definition, limitation,
and label kind. Metrics include total modeled objects, active satellites,
inactive satellites, rocket bodies, debris population, other objects, modeled
close approaches and collisions (**null unless actual screening/cascade results
are supplied**), population growth (absolute and percent), average annual
growth, debris generation rate, debris events per year, modeled debris events,
cumulative deployed/retired/disposed/generated/removed, cumulative resource
units, retirement rate, disposal compliance, removal capacity, screening
workload proxy (possible object pairs), and region utilization. No universal
sustainability score is produced.

**Included processes:** annual deployment, retirement, disposal with compliance
and delay, natural decay from lifetime assumptions, scenario-input debris
generation, hypothetical removal with lead time/success/cost.
**Excluded processes:** individual orbital propagation or spatial positions of
population objects, collisions derived from counts/density/screening, J2/drag
details/solar activity/third-body effects, interaction-triggered breakup
chains, launch failures/economics/policy feedback, spacecraft reliability,
service capacity, coverage, or mission performance. Results are not a reliable
forecast of Earth's real future orbital environment.

## 9. Clean Up Earth's Orbit challenge

`MitigationModel` defines the challenge workflow, baseline
(`SIMULATED HYPOTHETICAL BASELINE`), strategies, and editable intervention
assumptions. Strategies: reduce future deployment rates, improve end-of-life
disposal, active debris removal, balanced mitigation, or custom. Active
removal is a simplified expected-value model with target region, modeled
removal rate, mission lead time (whole years), success fraction, per-object
resource cost, and an explicit lead time before removals begin; objects do not
disappear immediately. Removal removes debris/derelict objects from the target
region (all regions if `all`) capped by availability; it does not simulate
rendezvous, launch, or individual missions.

`evaluateCleanupChallenge` runs the chosen scenario and a no-intervention
baseline over the same baseline population and duration, then evaluates four
transparent criteria:

- **Debris reduction:** modeled final debris reduced by at least **10%**
  relative to baseline;
- **Infrastructure impact:** final active satellites retain at least **45%**
  of baseline final active satellites;
- **Resource budget:** cumulative modeled removal resource consumption
  **≤ 60,000** relative units;
- **Screening workload proxy:** total possible object pairs reduced by at
  least **10%** relative to baseline.

The result reports criteria met, pass/fail, debrief, modeled debris/active
metrics, time until target reduction, resource consumption, removals, and
limitations. Tradeoffs are explicit: the reduction/deployment preset can meet
debris and resource criteria while failing active-satellite retention or
screening-workload criteria. The active-removal preset is calibrated to pass
all four under the documented assumptions; it is not an operational plan.

## 10. Guided experiments and platform integration

Four experiments in `lib/sustainability/experiments/sustainabilityExperiments.ts`:

- **A — The Crowded Orbit:** inspect ≥3 objects, ≥2 categories, ≥2 regions,
  apply a filter, view calculated density analysis.
- **B — The Close Approach:** run screening, inspect a conjunction, open the
  separation-over-time series, open the `conjunction-screening` explanation.
- **C — Avoid the Collision:** evaluate a maneuver, evaluate one that increases
  modeled miss distance, save a proposal, open the `orbital-maneuver`
  explanation.
- **D — The Future of Earth's Orbit:** edit a scenario assumption, run a
  scenario, compare policies, evaluate the cleanup challenge.

Progress is derived from actual recorded workspace activity
(`store/sustainabilityStore.ts` activity state); progress can be reset.

Integration:

- **Real-World Space:** reuses adapter/API/catalog records, SGP4, provenance,
  and freshness; a "Space Sustainability" handoff link opens the workspace,
  which adopts an already loaded real catalog when no group is requested.
- **Digital Twin Mode:** distinction preserved; real catalog objects can be
  loaded into isolated sustainability experiments/screening; hypothetical
  objects/fragments remain separate and never enter the Twin or catalog.
- **Operations Control:** Resources tab includes an isolated avoidance-maneuver
  review showing the latest evaluated maneuver, assumed propellant estimate,
  separation change, mission tradeoffs, and active operational budget
  constraints (maintenance/repositioning/upgrade units). The two unit systems
  are separate and nothing is enqueued; existing simulated repositioning
  events remain explicit schedule/asset actions.
- **Design Lab:** the evaluation report includes an optional orbital
  sustainability check computed from the saved design inventory using the same
  region/altitude-shell density definitions, with optional max-objects-per-shell
  and max-LEO-share constraints; saved report comparison includes calculated
  orbital population comparison. This check does not alter objective scores or
  saved designs.
- **Infrastructure Intelligence:** Overview adds an orbital sustainability
  signals section derived from loaded sustainability objects and the latest
  screening result, using documented thresholds for single-region congestion,
  density driver, repeated close approaches, and debris composition; evidence
  and limitations are shown.
- **Analytics:** a Sustainability tab in the existing Analysis workspace reads
  the shared scenario/policy/cleanup results and loaded environment snapshot
  from the sustainability store; metrics are not duplicated or recalculated in
  a disconnected dashboard.
- **Academy:** 11 new concept explanations cover object classification,
  orbital population/density/debris, conjunction screening, relative velocity,
  miss distance, orbital maneuvers, debris mitigation, and long-term orbital
  sustainability.

## 11. Performance and accessibility considerations

- Conjunction screening uses radial broad-phase filtering, configurable pair
  and sample limits, deterministic bounded intervals (≤7 days), propagation
  reuse via per-object evaluators, batched async execution with progress and
  cancellation, and safe handling of invalid propagation.
- The 3D scene caps markers at 70 (priority: selected, compare,
  screening-selected, conjunction pair) and trajectories at 10 objects;
  counts/density/screening use the complete filtered object data and the cap is
  stated in the scene overlay.
- The workspace keeps the 3D Earth prominent on desktop with an overlay
  overview, collapsible layers panel, time controls, legend, and a scrollable
  five-section side panel; below `lg` the scene and panel stack vertically.
- Interactive controls use labels/aria attributes, keyboard-focusable native
  controls, shape plus color and text labels for object categories, expandable
  technical explanation levels, and non-color status text/legends.
- No calculations run in React components; simulation/store logic stays in
  pure `lib/sustainability/**` modules.

## 12. Testing and known limitations

Automated tests (Vitest):

- `tests/sustainabilityEnvironment.test.ts`: classification/region rules,
  hypothetical validation/provenance/isolation, extended catalog categories and
  read-only catalog build, registry dedup/filtering, deterministic population,
  density shell/cell/missing-data calculations, environment summary and baseline
  counts.
- `tests/sustainabilityConjunctionManeuver.test.ts`: analytical close-approach
  reference case with known miss distance/relative speed, deterministic sync
  vs async/cancel results, request validation and unavailable propagation
  handling, radial broad-phase filtering, separation series from propagated
  positions, screening report, RTN and element-adjustment maneuver evaluation,
  catalog non-mutation, and unsupported/invalid maneuver rejection.
- `tests/sustainabilityDebrisModel.test.ts`: seeded deterministic fragments,
  unique ids, lineage/provenance, parent isolation, dynamic fragment
  propagation, debris impact report, bounded cascade with no fabricated
  collisions, scenario determinism/validation, explainable A–D policy
  differences, cleanup challenge criteria/tradeoffs, and experiment progress.
- `tests/sustainabilityIntegration.test.ts`: injected-fetch CelesTrak group
  retrieval/cap/cache immutability and styles, plus end-to-end store workflow
  (hypotheticals, filters, async screening, conjunction inspection, separation
  series, report, maneuver evaluation/save/discard/delete, scenario/policy
  comparison, cleanup challenge, experiment completion, debris/impact, and real
  catalog isolation).
- Existing Phase 1–12 tests remain in the same suite.

Known limitations:

- Public GP data provides no covariance, uncertainty, spacecraft size, mass, or
  operational status; geometric screening is not operational conjunction
  assessment and no collision probability is calculated.
- TEME is treated as CONFLUX ECI without J2000/GCRF rotation; Earth is
  spherical (6,371 km) for derived/geodetic quantities. SGP4 accuracy degrades
  with element age (>7 days warning, >30 days refused).
- Two-body propagation for hypotheticals/fragments/maneuvers omits J2, drag,
  solar radiation pressure, third-body effects, relativity, and finite-thrust
  dynamics; SGP4 vs two-body differences contribute to maneuver miss-distance
  changes.
- Debris fragmentation, size/mass distribution (when supplied), cascade
  collision radius, and removal resource costs are simplified ASSUMED
  educational models, not calibrated breakup or operations models.
- Long-term sustainability counts are annual mean-field expected values; they
  do not model spatial propagation, interactions, or real policy dynamics and
  are not forecasts.
- Group catalog responses are capped at 300 records (with a sampled-dataset
  warning) and the bundled offline snapshot contains no debris group. Live
  network access was unavailable in this environment.
- Fragments and crashes are bounded by configured limits; screening can be
  computationally expensive for large selections and truncates pairs/samples
  with explicit warnings.

## 13. Commands

```bash
npm install
npm run dev        # development server, open /sustainability
npm run build      # production build
npm run start      # serve production build
npm run typecheck
npm run lint
npm test
```

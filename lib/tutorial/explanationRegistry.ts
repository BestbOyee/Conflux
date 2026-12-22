/**
 * Centralized explanation registry for CONFLUX Academy and the persistent
 * "What am I looking at?" help control.
 *
 * All concept and interface copy lives here. Components look explanations up
 * by id instead of scattering educational text across the UI. The registry is
 * pure data plus lookup helpers; it does not import React, Zustand, or Three.
 */

import type { InterfaceExplanation, TutorialExplanation } from "@/types/tutorial";

export const EXPLANATIONS: readonly TutorialExplanation[] = [
  {
    id: "orbital-altitude",
    term: "Orbital altitude",
    category: "orbit",
    definition:
      "Orbital altitude is the height of a satellite above a reference surface, usually Earth's mean surface.",
    whyItMatters:
      "Altitude controls how fast a satellite moves, how long one orbit takes, and how much of Earth it can see at once.",
    inConflux:
      "The satellite inspector converts the engine's position to geodetic altitude. Orbit edits accept 160 km to 100,000 km above the spherical 6,371 km Earth model.",
    example:
      "A satellite at about 550 km finishes one orbit in roughly 95 minutes. A geostationary altitude of about 35,786 km takes almost 24 hours.",
    relatedIds: ["orbital-period", "orbital-inclination"],
  },
  {
    id: "orbital-inclination",
    term: "Orbital inclination",
    category: "orbit",
    definition:
      "Inclination is the angle between a satellite's orbital plane and Earth's equator.",
    whyItMatters:
      "It sets the latitude range the satellite can pass over. A polar orbit can see the whole planet; an equatorial orbit stays near the equator.",
    inConflux:
      "The engine uses inclination as part of the circular orbit elements and draws one sampled track per distinct orbital plane. The inspector shows it in degrees.",
    example:
      "Inclination 0° is equatorial, 53° reaches latitudes up to about 53° north and south, and 90° passes over both poles.",
    relatedIds: ["orbital-altitude", "orbital-period"],
  },
  {
    id: "orbital-period",
    term: "Orbital period",
    category: "orbit",
    definition:
      "Orbital period is the time a satellite takes to complete one full trip around Earth.",
    whyItMatters:
      "It determines how often a satellite returns over the same region and how quickly its links change.",
    inConflux:
      "CONFLUX computes the period from the two-body circular orbit equation using the semi-major axis and Earth's gravitational parameter.",
    example:
      "A lower satellite has a shorter period; a higher satellite has a longer period. At about 35,786 km, the period is close to one day.",
    relatedIds: ["orbital-altitude", "orbital-inclination"],
  },
  {
    id: "ground-stations",
    term: "Ground stations",
    category: "network",
    definition:
      "Ground stations are facilities on Earth that send data to satellites and receive data from them.",
    whyItMatters:
      "They connect the space network to users and control centers. Their locations decide when satellites can reach the ground.",
    inConflux:
      "Each station has geodetic latitude, longitude, elevation, minimum elevation angle, range, and capacity. The engine builds satellite-ground links only when visibility rules pass.",
    example:
      "A station in Norway sees high-inclination and polar satellites more often than an equatorial station.",
    relatedIds: ["line-of-sight", "communication-links", "network-connectivity"],
  },
  {
    id: "line-of-sight",
    term: "Line of sight",
    category: "network",
    definition:
      "Line of sight means a straight path between a satellite and a station is not blocked by Earth.",
    whyItMatters:
      "A radio link cannot pass through the planet. Visibility limits where and when communication is possible.",
    inConflux:
      "The visibility model checks operational status, minimum elevation angle, maximum range, and whether the straight segment between endpoints passes through the spherical Earth.",
    example:
      "A satellite just below the horizon is hidden by Earth even if it is close to the station.",
    relatedIds: ["ground-stations", "communication-links"],
  },
  {
    id: "communication-links",
    term: "Communication links",
    category: "network",
    definition:
      "A communication link is a permitted connection between two nodes that can carry data at the current simulation time.",
    whyItMatters:
      "Links turn separate satellites and stations into a network. Losing a link can isolate a node even if the node still works.",
    inConflux:
      "Links are rebuilt from visibility and status rules. A link is either active, failed after an operator interruption, or absent. Inter-satellite links exist only when a scenario enables them.",
    example:
      "A satellite passing over a station creates an active satellite-ground link. When it moves below the minimum elevation, that link disappears.",
    relatedIds: ["line-of-sight", "network-connectivity", "communication-capacity"],
  },
  {
    id: "network-connectivity",
    term: "Network connectivity",
    category: "network",
    definition:
      "Network connectivity describes whether nodes can reach each other, and especially whether satellites can reach an operational ground station, through active links.",
    whyItMatters:
      "An operational satellite is not useful if it has no path to the ground. Connectivity reveals hidden dependencies.",
    inConflux:
      "The engine recomputes the graph from active links. The Network inspector and Analysis workspace report ground-reachable satellites, disconnected nodes, and connected components.",
    example:
      "If a station fails and no other station or relay path is visible, a working satellite becomes ground-unreachable.",
    relatedIds: ["connected-components", "communication-links", "redundancy"],
  },
  {
    id: "connected-components",
    term: "Connected components",
    category: "network",
    definition:
      "A connected component is a group of nodes that can all reach each other through active links. Separate groups cannot communicate through the graph.",
    whyItMatters:
      "More components usually mean a more fragmented network. The largest component shows how much of the network stays joined.",
    inConflux:
      "The pure graph module computes components for every active-link snapshot. The Network inspector lists each component and its nodes.",
    example:
      "A network of 18 nodes with 1 component is fully joined. If a failure splits it into 3 components, two groups have lost paths to each other.",
    relatedIds: ["network-connectivity", "redundancy"],
  },
  {
    id: "redundancy",
    term: "Redundancy",
    category: "network",
    definition:
      "Redundancy is spare capacity or an alternate path that keeps a system working when one part fails.",
    whyItMatters:
      "Redundant designs tolerate failures better. A single path or single station can become a single point of failure.",
    inConflux:
      "Alternate paths come from the actual active graph. The Analysis workspace also measures hypothetical single-node removal impact and criticality; those calculations do not change the active simulation.",
    example:
      "If two ground stations can both see a satellite, losing one station may not disconnect it.",
    relatedIds: ["network-connectivity", "bottlenecks", "resilience"],
  },
  {
    id: "bottlenecks",
    term: "Bottlenecks",
    category: "measurement",
    definition:
      "A bottleneck is a node, link, or resource whose limits or position constrain what the rest of the system can do.",
    whyItMatters:
      "Improving a non-bottleneck part may not improve overall performance. Bottlenecks show where to focus design effort.",
    inConflux:
      "The Bottlenecks tab ranks operational nodes by hypothetical single-node removal impact and separately lists overloaded links, near-capacity links, high-utilization stations, and constrained satellites.",
    example:
      "A link can carry 400 Mbps while demand is 600 Mbps, so 200 Mbps stays unserved even if other links have spare capacity.",
    relatedIds: ["communication-capacity", "redundancy", "optimization"],
  },
  {
    id: "communication-capacity",
    term: "Communication capacity",
    category: "measurement",
    definition:
      "Communication capacity is the maximum modeled data rate a link or node can carry, measured in megabits per second (Mbps).",
    whyItMatters:
      "Capacity limits how much demand can be served. Demand above capacity becomes unserved demand.",
    inConflux:
      "Link capacity is the minimum of the endpoint capacities. The engine allocates offered demand locally on each active link up to link and remaining node capacity. This is a simplified model, not measured bandwidth or routing.",
    example:
      "If a node has 800 Mbps capacity and 1,600 Mbps of offered demand, up to 800 Mbps may be served and the rest is unserved.",
    relatedIds: ["bottlenecks", "coverage", "network-connectivity"],
  },
  {
    id: "coverage",
    term: "Coverage",
    category: "measurement",
    definition:
      "Coverage is the fraction of a chosen area that meets a visibility or access rule.",
    whyItMatters:
      "Coverage shows where a constellation can provide service. It depends on orbit geometry, elevation limits, and station placement.",
    inConflux:
      "CONFLUX samples a latitude/longitude grid and evaluates three definitions: geometric visibility, operational coverage, and ground-network access. These are sampled estimates, not continuous guarantees.",
    example:
      "At a 15° grid, 40 of 100 sampled points covered means about 40% sampled coverage. A finer grid can change the measured value.",
    relatedIds: ["orbital-inclination", "ground-stations", "resilience"],
  },
  {
    id: "infrastructure-availability",
    term: "Infrastructure availability",
    category: "measurement",
    definition:
      "Infrastructure availability is the fraction of satellites and ground stations that are currently operational.",
    whyItMatters:
      "It separates failed hardware from network problems. A node can be available but still disconnected.",
    inConflux:
      "The resilience assessment counts operational satellites and stations over the total. Offline satellites and disabled stations reduce availability; disconnected nodes do not.",
    example:
      "If 11 of 12 satellites and all 6 stations are operational, availability is 17 of 18, about 94.4%.",
    relatedIds: ["resilience", "network-connectivity"],
  },
  {
    id: "resilience",
    term: "Resilience",
    category: "measurement",
    definition:
      "Resilience is the ability of a system to keep working, or recover its function, when part of it is disrupted.",
    whyItMatters:
      "A design can look strong when everything works and fail badly after one outage. Resilience measures performance under stress.",
    inConflux:
      "CONFLUX uses a defined analytical composite: R = 100 × (wₐA + w꜀C + w𝓰G + w_bB), combining availability, connectivity, coverage, and demand served. It is a CONFLUX-defined metric, not a universal standard. Missing components make the score not measurable instead of zero.",
    example:
      "Two constellations may have the same coverage at t = 0, but the one that keeps more ground-connected satellites after one failure is more resilient.",
    relatedIds: ["infrastructure-availability", "network-connectivity", "coverage", "communication-capacity"],
  },
  {
    id: "optimization",
    term: "Optimization",
    category: "design",
    definition:
      "Optimization is the process of choosing the best configuration you can find while respecting explicit limits.",
    whyItMatters:
      "Engineering requires tradeoffs. Optimization makes goals and constraints explicit so alternatives can be compared fairly.",
    inConflux:
      "The optimizer tests candidate additions in isolated engine copies using a deterministic greedy search. It returns a heuristic best-found result, not a proof of global optimality. The active simulation changes only if you apply a configuration to a working scenario.",
    example:
      "With a budget of 1,400 simulated cost units, the optimizer might add two satellites and a ground station, but it must reject any combination that exceeds the budget.",
    relatedIds: ["bottlenecks", "resilience", "redundancy"],
  },
  {
    id: "cascading-failures",
    term: "Cascading failures",
    category: "network",
    definition:
      "A cascading failure is a secondary failure caused by the consequences of an earlier failure, rather than by a separate direct action.",
    whyItMatters:
      "It helps separate what broke directly from what failed later because the system was stressed.",
    inConflux:
      "CONFLUX models direct changes as typed events. Rebuilding the graph can create indirect consequences such as lost ground access, but disconnected nodes stay operational. Power depletion is the only automatic secondary failure; overload does not auto-fail nodes.",
    example:
      "Disabling a station directly removes its links. A satellite that loses its only ground path is an indirect consequence, not an offline satellite.",
    relatedIds: ["redundancy", "network-connectivity"],
  },
  {
    id: "baseline-performance",
    term: "Baseline-relative performance",
    category: "measurement",
    definition:
      "Baseline-relative performance compares current served throughput with the baseline measured when the scenario loaded.",
    whyItMatters:
      "It gives a direct before-and-after view: how much served communication demand remains after a disruption compared with the start.",
    inConflux:
      "CONFLUX reports P = Q_after / Q_baseline, where Q is allocated (served) demand in Mbps. If baseline Q is zero, P is reported as undefined rather than inventing a value.",
    example:
      "If baseline served demand was 1,200 Mbps and after a failure it is 900 Mbps, P = 0.750.",
    relatedIds: ["resilience", "communication-capacity"],
  },
];

export const INTERFACE_EXPLANATIONS: readonly InterfaceExplanation[] = [
  {
    id: "viewport",
    label: "3D Earth viewport",
    whatItIs: "The interactive 3D scene showing Earth, satellites, orbits, stations, and links.",
    whatItDoes: "Drag to orbit the camera; scroll or pinch to zoom; click a node or link to select it.",
    whyItMatters: "It makes orbital motion and network geometry visible instead of abstract.",
    simulationEffect:
      "Moving the camera changes only the view, never the simulation. Node positions, orbit rings, and links come from the live engine state.",
    terminology: ["ECI frame", "orbit", "line of sight", "marker"],
    conceptIds: ["orbital-altitude", "communication-links"],
  },
  {
    id: "simulation-controls",
    label: "Simulation controls",
    whatItIs: "Play/pause, one-step advance, reset, and time-rate presets below the scene.",
    whatItDoes: "Starts or pauses the clock, advances one fixed step, changes time acceleration, or resets the scenario.",
    whyItMatters: "You control simulated time to observe orbital motion and disruptions.",
    simulationEffect:
      "Play and time rate change clock speed. Step advances exactly one fixed 1 s simulation step. Reset restores initial infrastructure and clears events.",
    terminology: ["fixed step", "time acceleration", "simulated time"],
    conceptIds: ["orbital-period"],
  },
  {
    id: "timeline",
    label: "Simulation timeline",
    whatItIs: "A live status strip showing simulated elapsed time and event markers.",
    whatItDoes: "Shows when events occurred during the run and whether the clock is running.",
    whyItMatters: "It links events to the simulation time at which they happened.",
    simulationEffect:
      "It is a readout only. History cannot be scrubbed or replayed because the engine does not reconstruct past states.",
    terminology: ["simulated time", "event history"],
    conceptIds: ["baseline-performance"],
  },
  {
    id: "layer-controls",
    label: "Layers control",
    whatItIs: "A popover with ten visualization layers for the 3D scene.",
    whatItDoes: "Toggles Earth, atmosphere, orbits, markers, links, connectivity, coverage, failed infrastructure, and analysis overlays.",
    whyItMatters: "It lets you focus on one part of the system without changing the simulation.",
    simulationEffect:
      "Presentation only. Toggles never change the engine, network graph, metrics, or event history. Saved preferences are stored in this browser.",
    terminology: ["visualization layer", "overlay"],
    conceptIds: ["coverage", "network-connectivity"],
  },
  {
    id: "context-panel",
    label: "Context panel",
    whatItIs: "The right-hand panel with Inspect, Manage, and Network tabs.",
    whatItDoes: "Shows the selected object, scenario controls, disruption tools, event history, infrastructure lists, and network analytics.",
    whyItMatters: "It is the main place to read and act on the current simulation state.",
    simulationEffect:
      "Switching tabs changes only the interface. Actions inside the tabs dispatch real typed events or edit presentation settings.",
    terminology: ["inspector", "scenario", "network graph"],
    conceptIds: ["network-connectivity"],
  },
  {
    id: "context-tab-inspect",
    label: "Inspect tab",
    whatItIs: "The tab that shows the selected satellite, ground station, or link and the disruption workflow.",
    whatItDoes: "Displays live details, lets you disable or enable infrastructure, and shows event history and before/after analysis.",
    whyItMatters: "It connects an object's live state to the actions that change it.",
    simulationEffect:
      "Inspector actions dispatch validated engine events. Displays read the throttled simulation snapshot.",
    terminology: ["inspector", "typed event"],
    conceptIds: ["orbital-altitude", "communication-links"],
  },
  {
    id: "context-tab-manage",
    label: "Manage tab",
    whatItIs: "The tab with searchable satellite and ground-station lists and CRUD controls.",
    whatItDoes: "Lets you select, add, edit, disable, restore, or remove infrastructure.",
    whyItMatters: "It provides a reliable alternative to clicking small 3D markers, especially on mobile.",
    simulationEffect:
      "Every add, edit, disable, or remove action sends a validated typed event and rebuilds the network.",
    terminology: ["CRUD", "typed event", "engine state"],
    conceptIds: ["ground-stations"],
  },
  {
    id: "context-tab-network",
    label: "Network tab",
    whatItIs: "The tab showing network metrics, active and failed links, connected components, and nodes.",
    whatItDoes: "Lets you select a link and inspect connectivity, isolated infrastructure, capacity, and demand metrics.",
    whyItMatters: "It exposes the graph structure behind the 3D lines.",
    simulationEffect: "Read-only view of the live network graph and engine metrics.",
    terminology: ["active link", "connected component", "isolated node"],
    conceptIds: ["network-connectivity", "connected-components", "communication-capacity"],
  },
  {
    id: "satellite-inspector",
    label: "Satellite inspector",
    whatItIs: "The detail card for the selected satellite.",
    whatItDoes: "Shows altitude, speed, inclination, period, position, connectivity, power, demand, orbit editing, and disable/enable controls.",
    whyItMatters: "It is where orbital and network state can be read and changed for one satellite.",
    simulationEffect:
      "Orbit edits and power or status changes dispatch engine events. Values come from the live engine snapshot and shared propagation model.",
    terminology: ["orbital elements", "semi-major axis", "connectivity"],
    conceptIds: ["orbital-altitude", "orbital-inclination", "orbital-period", "redundancy"],
  },
  {
    id: "ground-station-inspector",
    label: "Ground station inspector",
    whatItIs: "The detail card for the selected ground station.",
    whatItDoes: "Shows location, elevation limit, range, capacity, visible satellites, active links, and edit/disable/remove controls.",
    whyItMatters: "Station placement and limits control where satellites can connect to the ground.",
    simulationEffect:
      "Station changes dispatch validated events and immediately rebuild links and metrics.",
    terminology: ["geodetic coordinates", "minimum elevation", "range"],
    conceptIds: ["ground-stations", "line-of-sight"],
  },
  {
    id: "link-inspector",
    label: "Link inspector",
    whatItIs: "The detail card for a selected communication link.",
    whatItDoes: "Shows endpoints, capacity, utilization, offered and allocated demand, distance, elevation, latency, and interrupt/restore controls.",
    whyItMatters: "It shows why a link exists and how much demand it can carry.",
    simulationEffect:
      "Interrupting a link marks it failed until restored. Restoring respects current visibility and endpoint status.",
    terminology: ["capacity", "utilization", "latency"],
    conceptIds: ["communication-links", "communication-capacity"],
  },
  {
    id: "disruption-controls",
    label: "Disruption controls",
    whatItIs: "The panel for disabling infrastructure, interrupting links, and changing demand.",
    whatItDoes: "Sends real typed events for satellite, station, link, power, and demand experiments.",
    whyItMatters: "It is how you test the network without writing code or inventing outcomes.",
    simulationEffect:
      "Accepted events update the engine, rebuild the network, and record direct effects and indirect consequences. Rejected events do not change state.",
    terminology: ["disruption", "typed event", "cascade"],
    conceptIds: ["cascading-failures", "redundancy"],
  },
  {
    id: "event-history",
    label: "Event history",
    whatItIs: "A chronological list of simulation events with direct effects and indirect consequences.",
    whatItDoes: "Shows each event's time, source, description, affected nodes and links, and causal links.",
    whyItMatters: "It separates what you caused directly from what happened through the network.",
    simulationEffect: "Read-only record of engine events, ordered by simulation time.",
    terminology: ["direct effect", "consequence", "causal chain"],
    conceptIds: ["cascading-failures", "redundancy"],
  },
  {
    id: "before-after-analysis",
    label: "Before / after analysis",
    whatItIs: "A comparison of baseline metrics captured at scenario load with current metrics.",
    whatItDoes: "Lists metric changes and shows a hypothetical single-node removal impact for the selected node.",
    whyItMatters: "It makes disruption impact measurable, not only visual.",
    simulationEffect:
      "Baseline values stay fixed until reset. Hypothetical removal uses isolated calculations and never changes the active simulation.",
    terminology: ["baseline", "delta", "hypothetical removal"],
    conceptIds: ["baseline-performance", "resilience"],
  },
  {
    id: "network-inspector",
    label: "Network inspector",
    whatItIs: "The live graph summary inside the Network tab.",
    whatItDoes: "Lists connectivity status, metrics, active and failed links, components, isolated nodes, and node degrees.",
    whyItMatters: "It exposes disconnection and fragmentation that may be hard to see in 3D.",
    simulationEffect: "Read-only display derived from the engine snapshot and pure graph analysis.",
    terminology: ["graph", "component", "degree", "density"],
    conceptIds: ["network-connectivity", "connected-components"],
  },
  {
    id: "satellite-manager",
    label: "Satellite manager",
    whatItIs: "A searchable, filterable list of satellites in the current scenario.",
    whatItDoes: "Lets you select, add, edit, disable, restore, or remove satellites.",
    whyItMatters: "It shows all satellites, including offline ones, without needing the 3D view.",
    simulationEffect: "Changes dispatch typed events and rebuild the network in the engine.",
    terminology: ["filter", "status", "CRUD"],
    conceptIds: ["infrastructure-availability"],
  },
  {
    id: "ground-station-manager",
    label: "Ground station manager",
    whatItIs: "A searchable list of ground stations in the current scenario.",
    whatItDoes: "Lets you select, add, edit, disable, restore, or remove ground stations.",
    whyItMatters: "It provides a reliable way to work with stations on any screen size.",
    simulationEffect: "Changes dispatch typed events and rebuild links and metrics.",
    terminology: ["station", "capacity", "geodetic"],
    conceptIds: ["ground-stations"],
  },
  {
    id: "navigation",
    label: "Workspace navigation",
    whatItIs: "The sidebar links for the five workspace modes, plus CONFLUX Academy.",
    whatItDoes: "Switches between Simulation, Infrastructure, Experiments, Analysis, and Optimization, or opens Academy.",
    whyItMatters: "It keeps the same live simulation while changing which tools are in focus.",
    simulationEffect:
      "Navigation changes interface state and routes only. The simulation clock keeps running while you move between sections.",
    terminology: ["workspace mode", "route"],
    conceptIds: [],
  },
  {
    id: "header-clock",
    label: "Header simulation clock",
    whatItIs: "A compact clock readout in the top bar.",
    whatItDoes: "Shows simulated UTC, running or paused state, and the current time rate.",
    whyItMatters: "You always know what simulated time the rest of the interface refers to.",
    simulationEffect: "Read-only. It reflects the single shared simulation clock.",
    terminology: ["UTC", "epoch", "time acceleration"],
    conceptIds: ["orbital-period"],
  },
  {
    id: "experiments-catalog",
    label: "Guided experiments catalog",
    whatItIs: "The Experiments page with eight real scenarios and challenge tracks.",
    whatItDoes: "Explains objectives, initial metrics, completion criteria, and opens scenarios in the simulation or analysis workspace.",
    whyItMatters: "It offers open-ended investigations; CONFLUX Academy missions are the guided tutorial path.",
    simulationEffect: "Opening a track loads a registered scenario at its initial state. Experiments are not tutorials.",
    terminology: ["scenario registry", "guided track", "completion criteria"],
    conceptIds: ["resilience"],
  },
  {
    id: "resilience-score",
    label: "Composite resilience score",
    whatItIs: "A 0–100 CONFLUX-defined score with editable priority weights.",
    whatItDoes: "Combines availability, connectivity, coverage, and demand served into one analytical number.",
    whyItMatters: "It gives a quick summary, but the separate components show why the score changed.",
    simulationEffect:
      "Calculated from the latest simulation snapshot. It uses stated weights and coverage settings; it is not a universal engineering standard.",
    terminology: ["composite metric", "weight", "component"],
    conceptIds: ["resilience"],
  },
  {
    id: "coverage-card",
    label: "Coverage summary",
    whatItIs: "The G · Coverage card and geographic coverage controls.",
    whatItDoes: "Shows sampled coverage, region, grid spacing, minimum elevation, and the coverage definition used for score G.",
    whyItMatters: "Coverage depends heavily on how you define and sample it.",
    simulationEffect:
      "Read-only analytical sampling of geometric visibility, operational coverage, or ground-network access.",
    terminology: ["sampling grid", "elevation mask", "access"],
    conceptIds: ["coverage"],
  },
  {
    id: "connectivity-card",
    label: "Connectivity summary",
    whatItIs: "The C · Connectivity card.",
    whatItDoes: "Shows ground-connected operational satellites, connected components, largest component size, and isolated nodes.",
    whyItMatters: "Operational nodes can still be unreachable; this card exposes that gap.",
    simulationEffect: "Read-only calculation from the current network graph.",
    terminology: ["ground-connected", "component", "isolated"],
    conceptIds: ["network-connectivity", "connected-components"],
  },
  {
    id: "capacity-card",
    label: "Capacity summary",
    whatItIs: "The B · Demand served card and capacity status list.",
    whatItDoes: "Shows served and unserved demand, overloaded links, available capacity, and used capacity.",
    whyItMatters: "It distinguishes connectivity from the ability to carry requested data.",
    simulationEffect: "Read-only calculation from local link allocation and engine metrics.",
    terminology: ["Mbps", "offered demand", "unserved demand"],
    conceptIds: ["communication-capacity"],
  },
  {
    id: "availability-card",
    label: "Availability summary",
    whatItIs: "The A · Availability card.",
    whatItDoes: "Shows the fraction and counts of operational satellites and ground stations.",
    whyItMatters: "It separates failed infrastructure from disconnected infrastructure.",
    simulationEffect: "Read-only calculation from node operational status.",
    terminology: ["operational", "offline"],
    conceptIds: ["infrastructure-availability"],
  },
  {
    id: "bottlenecks-panel",
    label: "Bottlenecks panel",
    whatItIs: "The Analysis tab for critical infrastructure and capacity bottlenecks.",
    whatItDoes: "Ranks nodes by hypothetical removal impact and lists overloaded or near-capacity links and stations.",
    whyItMatters: "It identifies where a network is structurally or quantitatively constrained.",
    simulationEffect:
      "Hypothetical calculations run on isolated graph copies and never change the active simulation.",
    terminology: ["criticality", "articulation point", "utilization"],
    conceptIds: ["bottlenecks", "redundancy"],
  },
  {
    id: "optimization-panel",
    label: "Optimizer panel",
    whatItIs: "The Optimize tab with objective, budget, constraints, observation window, and disruption tests.",
    whatItDoes: "Runs a deterministic greedy optimizer in a Web Worker and shows the best-found configuration.",
    whyItMatters: "It explores design alternatives under explicit tradeoffs.",
    simulationEffect:
      "Evaluates candidates in isolated engines. The active simulation is unchanged unless you apply the result to a working scenario.",
    terminology: ["objective", "constraint", "best-found heuristic"],
    conceptIds: ["optimization"],
  },
  {
    id: "design-panel",
    label: "My Design panel",
    whatItIs: "An interactive configuration builder for candidate additions and changes.",
    whatItDoes: "Lets you pick changes, evaluate them under the same metrics and disruption tests, and save a design for Compare.",
    whyItMatters: "It lets you test your own engineering tradeoffs instead of only accepting the optimizer result.",
    simulationEffect:
      "Evaluations use isolated engines. Designs stay hypothetical until previewed; the active simulation is not modified.",
    terminology: ["configuration", "constraint check", "tradeoff"],
    conceptIds: ["optimization", "redundancy"],
  },
  {
    id: "comparison-panel",
    label: "Compare panel",
    whatItIs: "A side-by-side comparison of two configurations under equivalent conditions.",
    whatItDoes: "Evaluates both with the same epoch, sample times, weights, coverage settings, and disruption tests.",
    whyItMatters: "Fair comparisons require the same conditions; it shows whether a redesign is actually better.",
    simulationEffect:
      "Runs isolated evaluations. It does not modify the active simulation or saved scenarios.",
    terminology: ["equivalent conditions", "delta", "sample"],
    conceptIds: ["resilience", "optimization"],
  },
  {
    id: "time-series-panel",
    label: "Time Series panel",
    whatItIs: "A multi-time evaluation of the current scenario configuration.",
    whatItDoes: "Samples metrics over an observation window and reports averages, minimums, and outage intervals.",
    whyItMatters: "Orbital geometry changes over time, so one snapshot can miss outages.",
    simulationEffect:
      "Evaluates isolated copies at sample times. Results are sampled estimates, not continuous guarantees.",
    terminology: ["time series", "outage interval", "sample"],
    conceptIds: ["coverage", "resilience"],
  },
  {
    id: "analytics-workspace",
    label: "Analysis workspace",
    whatItIs: "The workspace with Overview, Bottlenecks, Compare, Time Series, Optimize, and My Design tabs.",
    whatItDoes: "Measures resilience, compares designs, and optimizes configurations.",
    whyItMatters: "It turns simulation state into engineering measurements and tradeoffs.",
    simulationEffect:
      "Analysis tabs read the active scenario snapshot or run isolated evaluations. They do not change the active simulation.",
    terminology: ["resilience", "optimization", "comparison"],
    conceptIds: ["resilience", "optimization"],
  },
  {
    id: "academy-catalog",
    label: "CONFLUX Academy catalog",
    whatItIs: "The guided tutorial home with five interactive missions.",
    whatItDoes: "Starts, resumes, replays, and resets tutorial progress; links each mission to the real experiment it uses.",
    whyItMatters: "It is the structured learning path for new users.",
    simulationEffect:
      "Starting certain missions loads their linked registered scenario. Tutorial progress is stored separately from simulation and never changes saved scenario configurations.",
    terminology: ["mission", "tutorial progress", "scenario registry"],
    conceptIds: ["resilience"],
  },
  {
    id: "mission-card",
    label: "Academy mission card",
    whatItIs: "One of the five guided missions in CONFLUX Academy.",
    whatItDoes: "Shows the mission goal, steps, linked experiment, time estimate, and start/resume/replay controls.",
    whyItMatters: "It clearly labels a guided tutorial exercise, not a normal open-ended experiment.",
    simulationEffect:
      "Starting a mission displays a guided overlay that validates real application actions. Replay reloads the mission's linked scenario.",
    terminology: ["mission", "tutorial step"],
    conceptIds: [],
  },
  {
    id: "tutorial-card",
    label: "Academy guided overlay",
    whatItIs: "A compact floating card with spotlight highlighting for the current tutorial step.",
    whatItDoes: "Shows the instruction, explanation, progress, and validated Continue action while leaving the app usable.",
    whyItMatters: "It teaches in context without blocking the simulation or becoming a static slide deck.",
    simulationEffect:
      "The overlay only observes. It completes steps only after real application state or actions satisfy the step condition.",
    terminology: ["spotlight", "validation", "progress"],
    conceptIds: [],
  },
  {
    id: "entity-satellite",
    label: "Satellite",
    whatItIs: "A spacecraft node moving on an orbit around Earth.",
    whatItDoes: "Can form communication links with visible ground stations and, when enabled, with other satellites.",
    whyItMatters: "Satellites provide coverage and network paths; each one depends on its orbit and links.",
    simulationEffect:
      "The engine propagates position every step. Disabling a satellite removes it from the graph; restoring returns it to service.",
    terminology: ["orbit", "node", "operational status"],
    conceptIds: ["orbital-altitude", "orbital-inclination", "orbital-period"],
  },
  {
    id: "entity-ground-station",
    label: "Ground station",
    whatItIs: "A ground facility that communicates with visible satellites.",
    whatItDoes: "Connects satellites to the ground network when line of sight, range, elevation, and status permit.",
    whyItMatters: "Ground stations are gateways; without a reachable station, satellites cannot deliver data to Earth.",
    simulationEffect:
      "Station location and limits decide link visibility. Disabling or removing a station removes its links immediately.",
    terminology: ["geodetic", "elevation", "capacity"],
    conceptIds: ["ground-stations", "line-of-sight"],
  },
  {
    id: "entity-link",
    label: "Communication link",
    whatItIs: "An active or failed edge between two nodes in the current network graph.",
    whatItDoes: "Represents a permitted path that can carry modeled demand between endpoints.",
    whyItMatters: "Links define network connectivity; losing one can isolate a node or split a component.",
    simulationEffect:
      "Created by visibility and status rules. A failed link is excluded from the graph until restored and visible.",
    terminology: ["edge", "capacity", "utilization"],
    conceptIds: ["communication-links"],
  },
  {
    id: "what-am-i-looking-at",
    label: "What am I looking at? help",
    whatItIs: "An inspect-mode help control available in the header on every workspace page.",
    whatItDoes:
      "Turns on inspect mode. Click any highlighted control, panel, or selected 3D entity to read what it is, what it does, why it matters, and how it affects the simulation. It also lists the concept library.",
    whyItMatters:
      "It explains the exact interface element or simulated object in front of you at the moment you need it, without leaving the application.",
    simulationEffect:
      "Read-only. Inspecting never changes the simulation, selected scenario, or saved configurations.",
    terminology: ["inspect mode", "explanation registry", "contextual help"],
    conceptIds: ["network-connectivity", "resilience"],
  },
  {
    id: "onboarding",
    label: "Welcome guide",
    whatItIs: "A dismissible first-time panel explaining CONFLUX and offering three ways to begin.",
    whatItDoes: "Starts CONFLUX Academy, opens a sample experiment, or lets you explore independently.",
    whyItMatters: "It gives a new user a clear starting point without interrupting returning users.",
    simulationEffect:
      "Choosing a path may load a registered scenario or start a tutorial mission. Dismissing it never changes simulation state.",
    terminology: ["onboarding", "Academy"],
    conceptIds: [],
  },
];

const CONCEPT_BY_ID = new Map(EXPLANATIONS.map((entry) => [entry.id, entry]));
const INTERFACE_BY_ID = new Map(INTERFACE_EXPLANATIONS.map((entry) => [entry.id, entry]));

export function getExplanation(id: string | null | undefined): TutorialExplanation | null {
  return id === null || id === undefined ? null : (CONCEPT_BY_ID.get(id) ?? null);
}

export function getInterfaceExplanation(id: string | null | undefined): InterfaceExplanation | null {
  return id === null || id === undefined ? null : (INTERFACE_BY_ID.get(id) ?? null);
}

export function listExplanations(category?: TutorialExplanation["category"]): TutorialExplanation[] {
  return category === undefined
    ? [...EXPLANATIONS]
    : EXPLANATIONS.filter((entry) => entry.category === category);
}

export function listInterfaceExplanations(): InterfaceExplanation[] {
  return [...INTERFACE_EXPLANATIONS];
}

export function searchExplanations(query: string): {
  concepts: TutorialExplanation[];
  interfaceElements: InterfaceExplanation[];
} {
  const needle = query.trim().toLowerCase();
  if (needle.length === 0) {
    return { concepts: [...EXPLANATIONS], interfaceElements: [...INTERFACE_EXPLANATIONS] };
  }
  const matchesConcept = (entry: TutorialExplanation): boolean =>
    [
      entry.term,
      entry.definition,
      entry.whyItMatters,
      entry.inConflux,
      entry.example ?? "",
      entry.id,
    ].some((text) => text.toLowerCase().includes(needle));
  const matchesInterface = (entry: InterfaceExplanation): boolean =>
    [
      entry.label,
      entry.whatItIs,
      entry.whatItDoes,
      entry.whyItMatters,
      entry.simulationEffect,
      entry.id,
      ...entry.terminology,
    ].some((text) => text.toLowerCase().includes(needle));
  return {
    concepts: EXPLANATIONS.filter(matchesConcept),
    interfaceElements: INTERFACE_EXPLANATIONS.filter(matchesInterface),
  };
}

/** Required minimum concepts from the Phase 6 educational specification. */
export const REQUIRED_EXPLANATION_IDS: readonly string[] = [
  "orbital-altitude",
  "orbital-inclination",
  "orbital-period",
  "ground-stations",
  "line-of-sight",
  "communication-links",
  "network-connectivity",
  "connected-components",
  "redundancy",
  "bottlenecks",
  "communication-capacity",
  "coverage",
  "infrastructure-availability",
  "resilience",
  "optimization",
];

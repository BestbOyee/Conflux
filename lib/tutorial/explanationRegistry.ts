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
      "CONFLUX uses a defined analytical composite: R = 100 × Σ wᵢ xᵢ, combining availability, connectivity, coverage, and demand served, where wᵢ are normalized weights and xᵢ are the four components. It is a CONFLUX-defined metric, not a universal standard. Missing components make the score not measurable instead of zero.",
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
      "CONFLUX reports P = served demand after ÷ baseline served demand, where served demand is allocated demand in Mbps. If baseline served demand is zero, P is reported as undefined rather than inventing a value.",
    example:
      "If baseline served demand was 1,200 Mbps and after a failure it is 900 Mbps, P = 0.750.",
    relatedIds: ["resilience", "communication-capacity"],
  },
  {
    id: "space-weather",
    term: "Space weather (simplified model)",
    category: "orbit",
    definition:
      "Space weather here is a simplified event window that changes power and communication assumptions for selected satellites.",
    whyItMatters:
      "A single external event can degrade many satellites at once, reducing power reserves and link capacity without physically destroying hardware.",
    inConflux:
      "An active space-weather effect applies configurable power generation, power consumption, and communication capacity multipliers to selected satellites and can mark them degraded. The model is a simplified engineering approximation, not a physical space-weather propagation model. Recovery occurs when the time window ends unless a separate permanent failure exists.",
    example:
      "During The Solar Storm, nine satellites operate at 20% generation, double consumption, and 55% communication capacity for 600 simulated seconds.",
    relatedIds: ["baseline-performance", "redundancy", "communication-capacity"],
  },
  {
    id: "communication-interference",
    term: "Communication interference (simplified model)",
    category: "network",
    definition:
      "Communication interference is a temporary condition that reduces effective capacity or temporarily blocks selected communication links.",
    whyItMatters:
      "Lower link capacity can turn normal demand into overloaded links and unserved demand, even while satellites and stations remain operational.",
    inConflux:
      "An interference effect matches links by link id, station, region, or all links, then scales effective link capacity or marks matching links temporarily unavailable with failureKind \"temporary\". It is not a radio-frequency or electromagnetic propagation model. Capacity and availability return to normal when the effect ends.",
    example:
      "In The Global Communications Crisis, links touching selected regions drop to 35% capacity for part of the scenario.",
    relatedIds: ["communication-capacity", "bottlenecks", "communication-links"],
  },
  {
    id: "orbital-congestion",
    term: "Orbital congestion indicators",
    category: "orbit",
    definition:
      "Orbital congestion indicators describe how many satellites occupy simplified altitude shells and shared orbital planes.",
    whyItMatters:
      "Growing populations change distribution and design tradeoffs. Density indicators make crowded regions visible without claiming to predict collisions.",
    inConflux:
      "CONFLUX counts satellites per configured altitude shell, computes density = count / spherical-shell volume, and counts satellites sharing a plane within each shell. Regions are flagged against user-defined density and plane thresholds. These indicators are not collision probability, conjunction screening, or debris-risk estimates.",
    example:
      "The Congested Orbit scenario places a shared-plane cluster inside the 700–1,000 km shell; the indicator reports satellites per billion km³ and the busiest plane occupancy.",
    relatedIds: ["orbital-altitude", "orbital-inclination", "redundancy"],
  },
  {
    id: "demand-surge",
    term: "Demand surge",
    category: "measurement",
    definition:
      "A demand surge is a temporary increase in offered communication demand for selected regions, nodes, or all links.",
    whyItMatters:
      "Capacity that is sufficient at normal demand can become overloaded during a surge, producing unserved demand and revealing bottlenecks.",
    inConflux:
      "A demand-surge effect multiplies the base offered demand on matching links and adds optional Mbps for its duration. The existing local link capacity allocation then computes served demand, unserved demand, utilization, and overload. Base demand remains the existing default or explicit node overrides.",
    example:
      "In The Compound Failure, all active links are multiplied by 3 and gain 100 Mbps for 90 simulated seconds, overloading the 250 Mbps station links.",
    relatedIds: ["communication-capacity", "bottlenecks", "baseline-performance"],
  },
  {
    id: "advanced-scenarios",
    term: "Advanced multi-stage scenarios",
    category: "method",
    definition:
      "Advanced scenarios are data-driven experiments with scheduled events on simulated time, objectives, failure checks, and recorded user interventions.",
    whyItMatters:
      "Engineering problems usually combine several interacting disruptions. Multi-stage scenarios let you observe how effects compound and how interventions change outcomes.",
    inConflux:
      "Scenarios are registered in the scenario registry and reuse the existing engine, event system, power/network/demand models, and metrics. Events fire by simulated time or dependency; identical initial conditions and event sequences give deterministic results. Objectives are transparent threshold comparisons, not arbitrary success scores. Use the simulation timeline to scrub to any fixed step; the engine steps forward or replays the scenario with recorded user events to recalculate positions, links, outages, metrics, and event history at that timestamp.",
    example:
      "A scenario can start normally, introduce a demand surge, degrade links, disable a station, and then let you restore infrastructure and compare performance.",
    relatedIds: ["resilience", "bottlenecks", "redundancy"],
  },
  {
    id: "network-centrality",
    term: "Network centrality",
    category: "network",
    definition:
      "Centrality measures how important a node is to the shape of a network. Degree counts direct neighbors; betweenness counts how often a node lies on shortest paths between other nodes.",
    whyItMatters:
      "A node with many links is not always the most important one. A node that sits between otherwise separate groups can matter more even with only two links.",
    inConflux:
      "Dependency analysis builds the active-link graph from the current simulation. Degree centrality is the number of active neighbors. Betweenness uses Brandes' algorithm (unweighted, undirected) over connected pairs. Both are shown separately from removal consequences; the composite criticality score states its weights and normalization explicitly.",
    example:
      "A relay satellite linked to only two satellites can still have high betweenness if every path from one group to a ground station passes through it.",
    relatedIds: ["articulation-points", "single-points-of-failure", "bottlenecks"],
  },
  {
    id: "articulation-points",
    term: "Articulation points",
    category: "network",
    definition:
      "An articulation point is a node whose removal increases the number of connected components in the active graph.",
    whyItMatters:
      "When an articulation point fails, a single component splits into separate pieces even if the failed node itself was not the only source of traffic.",
    inConflux:
      "The shared CommunicationGraph uses Tarjan's algorithm on the active satellite-ground and inter-satellite links. Critical Infrastructure lists articulation points alongside individual measures, and single-node removal is recomputed in an isolated copy to show actual consequences.",
    example:
      "If only one satellite connects a cluster of relay satellites to the rest of the network, removing it splits the graph into two components.",
    relatedIds: ["single-points-of-failure", "network-fragmentation", "network-centrality"],
  },
  {
    id: "single-points-of-failure",
    term: "Single points of failure",
    category: "network",
    definition:
      "A single point of failure is one component whose loss alone causes a major loss of function, such as disconnecting satellites from all ground access or splitting the network.",
    whyItMatters:
      "Redundancy is a property of the active topology, not just the count of assets. Six stations can still leave one gateway as the only working path.",
    inConflux:
      "The intelligence engine marks a node as a single point of failure when it is an articulation point or when removal leaves operational satellites without ground access. Bridge links get the same treatment. Vulnerability Assessment attaches the measured removal consequence and evidence to each finding.",
    example:
      "In The Hidden Bottleneck, all six stations are online, but at the start only the Tokyo station has active satellite links; removing it removes ground access for its dependent satellite.",
    relatedIds: ["articulation-points", "redundancy", "vulnerability-assessment"],
  },
  {
    id: "network-fragmentation",
    term: "Network fragmentation",
    category: "network",
    definition:
      "Network fragmentation means the active graph is split into multiple connected components that cannot exchange traffic through modeled links.",
    whyItMatters:
      "Fragmented groups cannot route demand to each other or to shared ground gateways. Small components become easier to isolate completely.",
    inConflux:
      "Connected components are computed on all present nodes and active links. Topology Analysis reports each component, its operational nodes, diameter, and average path length. Fragmentation is one minus the largest component's share of nodes; the vulnerability assessment reports weakly connected operational regions separately.",
    example:
      "If satellite groups A and B have no active inter-satellite link and no shared path to a station, the topology view shows them as separate clusters.",
    relatedIds: ["articulation-points", "connected-components", "network-connectivity"],
  },
  {
    id: "infrastructure-dependencies",
    term: "Infrastructure dependencies",
    category: "network",
    definition:
      "A dependency means one component needs another to perform its function. Dependencies can be direct links, multi-hop operational routes, geographic service, shared bottlenecks, or alternative routes.",
    whyItMatters:
      "Not every active communication link is an operational dependency. A satellite can have a direct link to another satellite and still have no path to a ground station.",
    inConflux:
      "Dependency Explorer separates direct communication edges, operational ground-access routes, resource dependencies through shared bottleneck links, alternative routes, and sampled geographic service. Removing an offline node or unlinked satellite does not invent dependencies; everything comes from the current graph and model.",
    example:
      "Selecting a ground station shows which satellites lose all ground access without it and which regions it helps serve.",
    relatedIds: ["network-centrality", "single-points-of-failure", "bottlenecks"],
  },
  {
    id: "vulnerability-assessment",
    term: "Vulnerability assessment",
    category: "method",
    definition:
      "Vulnerability assessment finds weaknesses before a disruption happens. Each finding names the affected infrastructure, severity, simulation evidence, cause, consequences, and possible mitigations.",
    whyItMatters:
      "A prioritized weakness with evidence is more useful than a vague warning. It points to a specific component and a measurable consequence.",
    inConflux:
      "The engine evaluates single points of failure, ground-station dependence, limited alternative routes, insufficient redundancy, isolation, weak connectivity, capacity bottlenecks, geographic coverage gaps, and low power reserves. Severity uses documented thresholds on measured impact fractions; low-evidence issues are not generated to fill the interface.",
    example:
      "A capacity finding lists the link's capacity, utilization, unserved Mbps, and the nodes that depend on it, then suggests increasing capacity or adding a route.",
    relatedIds: ["stress-testing", "single-points-of-failure", "bottlenecks"],
  },
  {
    id: "stress-testing",
    term: "Stress testing",
    category: "method",
    definition:
      "Stress testing applies a hypothetical failure or load change to an isolated copy of the current simulation and compares the recalculated result with the baseline.",
    whyItMatters:
      "It lets you ask what if without breaking the running scenario or changing saved designs.",
    inConflux:
      "Each test clones state, applies removals, link failures, regional or percentage losses, capacity reductions, or demand increases, then recomputes visibility, links, connectivity, capacity, coverage, and resilience with the normal models. Baseline and after metrics are shown together; batches report how many cases ran and respect limits and cancellation.",
    example:
      "Remove a station in a stress test and compare ground-reachable satellites, active links, served demand, and coverage with the unchanged baseline.",
    relatedIds: ["vulnerability-assessment", "failure-propagation", "resilience"],
  },
  {
    id: "failure-propagation",
    term: "Failure propagation",
    category: "method",
    definition:
      "Failure propagation is the chain from a direct failure to later effects: lost links, disconnected infrastructure, traffic shifted to other links, capacity overload, and coverage loss.",
    whyItMatters:
      "Knowing the chain helps distinguish the component that failed from the components that only lost connectivity or capacity.",
    inConflux:
      "Intelligence compares before and after calculations and shows only supported stages. Direct failure, network disconnection, capacity shift, coverage loss, and genuine secondary node failure are separate labels; a secondary failure is not invented from unserved demand or isolation.",
    example:
      "A station outage removes its links, satellites without another station lose ground access, surviving links carry more traffic, and sampled coverage falls.",
    relatedIds: ["stress-testing", "bottlenecks", "infrastructure-dependencies"],
  },
  {
    id: "bottleneck-analysis",
    term: "Bottleneck analysis",
    category: "method",
    definition:
      "Bottleneck analysis finds the components or links that limit network performance: capacity ceilings, shared routes, and nodes whose removal causes large consequences.",
    whyItMatters:
      "Adding capacity at the wrong place may not help if another link or endpoint is the real limit.",
    inConflux:
      "Active links at or above 75% modeled utilization, with unserved demand, or with zero capacity are capacity bottlenecks. Dependency analysis shows which nodes share each bottleneck; criticality also ranks removal consequences, betweenness, articulation points, and lack of alternatives. Capacity bottleneck indicators are model findings, not radio measurements.",
    example:
      "If several satellites depend on one 120 Mbps station link under a demand surge, unserved demand appears on that link and the shared-bottleneck group lists all affected nodes.",
    relatedIds: ["communication-capacity", "vulnerability-assessment", "network-centrality"],
  },
  {
    id: "constellation-design",
    term: "Constellation design",
    category: "design",
    definition:
      "Constellation design is choosing how many satellites to deploy, their orbits and categories, and how ground stations connect them to users under budget and performance constraints.",
    whyItMatters:
      "More satellites or stations can raise coverage and resilience, but each addition costs budget and may not improve the metric you actually care about.",
    inConflux:
      "The Engineering Design Laboratory builds on the existing satellite and ground-station definitions. A design is evaluated in an isolated engine with real orbital propagation, visibility, network, capacity, resilience, and disruption models; the active simulation is never modified.",
    example:
      "Adding two communication satellites at different orbital phases can raise global coverage from 43.5% to about 50.8% at a cost of 200 relative units.",
    relatedIds: ["orbital-plane-selection", "satellite-distribution", "ground-station-placement", "engineering-tradeoffs"],
  },
  {
    id: "orbital-plane-selection",
    term: "Orbital plane selection",
    category: "design",
    definition:
      "An orbital plane is a circle of a given altitude, inclination, and right ascension of the ascending node (RAAN); choosing planes decides which latitudes and regions satellites pass over.",
    whyItMatters:
      "Inclination sets the latitude band, while RAAN rotates the plane around Earth's axis. Spreading planes avoids putting every satellite over the same region at the same time.",
    inConflux:
      "The design lab groups satellites by semi-major axis, inclination, and RAAN and draws one orbital track per plane. Presets such as LEO 550 km 53°, SSO 700 km 98°, and GEO 35,786 km 0° are starting points; all fields remain editable.",
    example:
      "A near-polar 98° orbit passes over high latitudes, while a 53° orbit reaches only about 53° north and south.",
    relatedIds: ["orbital-inclination", "orbital-altitude", "satellite-distribution"],
  },
  {
    id: "satellite-distribution",
    term: "Satellite distribution",
    category: "design",
    definition:
      "Satellite distribution is how satellites are spread across planes and spaced within each plane by their initial orbital anomaly.",
    whyItMatters:
      "Even spacing and distributed planes usually produce steadier coverage and redundancy than stacking satellites at the same orbital position.",
    inConflux:
      "Initial orbital anomaly (mean anomaly at epoch) places satellites along the orbit. Phase-shifted copies in the design optimizer and the plane summary show how distribution changes topology and post-disruption resilience. The propagator is deterministic.",
    example:
      "Eight satellites in two planes separated by 180° RAAN give different coverage and resilience than eight satellites in one plane with equal phase spacing.",
    relatedIds: ["orbital-plane-selection", "constellation-design", "resilience-requirements"],
  },
  {
    id: "ground-station-placement",
    term: "Ground station placement",
    category: "design",
    definition:
      "Ground station placement is selecting geodetic latitude and longitude (plus elevation and capacity) for facilities that connect satellites to the ground network.",
    whyItMatters:
      "Coverage overhead is not enough: a covered region needs a path to an operational station. Placement also affects which regions are connected and which stations become critical dependencies.",
    inConflux:
      "You can place stations by clicking the 3D globe or with the interactive map picker. Coordinates convert through the same spherical geodetic → ECEF → ECI transforms used by the simulation. Ground-network coverage is reported separately from operational coverage.",
    example:
      "A satellite can be overhead-covered over South America while ground-network coverage there is 0% if no visible station path exists.",
    relatedIds: ["ground-stations", "coverage", "infrastructure-dependencies", "constellation-design"],
  },
  {
    id: "communication-capacity-planning",
    term: "Communication capacity planning",
    category: "design",
    definition:
      "Capacity planning compares offered demand with satellite and ground-station link capacity to estimate served and unserved demand.",
    whyItMatters:
      "Coverage without enough capacity leaves users unserved, while capacity added where demand is low may waste budget.",
    inConflux:
      "Each satellite and station has a configured capacity in Mbps; link capacity is the minimum endpoint capacity under the network model. The report shows served demand fraction, served and unserved Mbps, and capacity bottlenecks. Capacity above the reference capacity costs the illustrative upgrade rate.",
    example:
      "Upgrading one 1,000 Mbps satellite by +200 Mbps costs 20 relative units in the lab cost model and may raise served demand under a capacity surge.",
    relatedIds: ["communication-capacity", "bottlenecks", "resource-allocation"],
  },
  {
    id: "resource-allocation",
    term: "Resource allocation",
    category: "design",
    definition:
      "Resource allocation is deciding how a limited budget is split across satellites, ground stations, and capacity upgrades to satisfy constraints and objectives.",
    whyItMatters:
      "Every unit spent on one component is unavailable for another. Allocation decisions create tradeoffs between coverage, capacity, resilience, and cost.",
    inConflux:
      "The lab cost model adds satellite count × satellite cost, ground station count × ground station cost, and capacity above reference × upgrade rate per 100 Mbps. Costs are simplified illustrative relative units, not real deployment prices. Budget and count violations are reported, never auto-corrected. In Operations Control, priority resource allocation divides limited link capacity among emergency, critical-infrastructure, navigation-timing, scientific, and general demand classes.",
    example:
      "Removing a satellite saves 100 relative units but may lower coverage or redundancy; removing a ground station saves 60 but can weaken ground-network access and resilience.",
    relatedIds: ["communication-capacity-planning", "engineering-tradeoffs", "constellation-design"],
  },
  {
    id: "multi-objective-optimization",
    term: "Multi-objective optimization",
    category: "method",
    definition:
      "Multi-objective optimization searches for designs that perform well on several competing measures at once, such as coverage, connectivity, resilience, capacity, and cost efficiency.",
    whyItMatters:
      "No single design is best on every measure. Hiding several measures behind one unexplained score makes tradeoffs invisible.",
    inConflux:
      "The lab reports every objective value separately. Balanced design uses explicit user importance values normalized to sum to 1, and shows the formula, contributions, and measured tradeoff notes. The objective definitions and weights are stored with the design and report.",
    example:
      "A design with 70% coverage and 40% resilience versus another with 50% coverage and 75% resilience is a tradeoff, not a single pass/fail.",
    relatedIds: ["optimization", "engineering-tradeoffs", "communication-capacity-planning"],
  },
  {
    id: "engineering-tradeoffs",
    term: "Engineering tradeoffs",
    category: "design",
    definition:
      "An engineering tradeoff is a measured loss in one measure that comes with a gain in another, such as lower cost but lower resilience under disruption.",
    whyItMatters:
      "Recognizing tradeoffs replaces vague claims of a universally best design with specific comparisons and explicit priorities.",
    inConflux:
      "Design reports list measured reasons and tradeoffs; comparison tables show both designs with deltas and advantages. The optimizer explains what improved, what worsened, and that its result is best-found rather than a proof of global optimality.",
    example:
      "The cost-efficiency optimizer may remove one satellite and three stations: cost falls from 1,560 to 1,280 units while coverage drops from 43.5% to 40.3% and resilience remains above the required target.",
    relatedIds: ["multi-objective-optimization", "resource-allocation", "design-validation"],
  },
  {
    id: "design-validation",
    term: "Design validation",
    category: "design",
    definition:
      "Design validation checks that a configuration is structurally valid and meets budget, count, capacity, coverage, connectivity, resilience, and disruption requirements before results are trusted.",
    whyItMatters:
      "Invalid configurations should produce clear reasons rather than misleading performance scores, and good design tools should never silently alter user choices to make them pass.",
    inConflux:
      "Pre-evaluation checks validate satellite/ground-station parameters, circular-orbit ranges, budget and counts, and capacity. The isolated evaluation adds measured performance gates and reports every unmet check as a constraint violation. An invalid design returns an invalid report without running the simulation.",
    example:
      "A design that exceeds its budget still shows its cost and violation; the interface does not delete a satellite automatically.",
    relatedIds: ["resource-allocation", "resilience-requirements", "engineering-tradeoffs"],
  },
  {
    id: "resilience-requirements",
    term: "Resilience requirements",
    category: "design",
    definition:
      "A resilience requirement sets a minimum acceptable performance before and after selected infrastructure failures or environmental disruptions.",
    whyItMatters:
      "Nominal coverage alone does not tell you whether a design keeps serving users when a satellite or station fails.",
    inConflux:
      "Designs select disruption tests using existing failure models: single/multiple satellite failure, ground-station outage, interference, capacity surge, space weather, and compound failure. The report measures before/after resilience, coverage degradation, connectivity, unserved demand, availability, and restoration snapshots in isolated engines.",
    example:
      "Adding two satellites raised average post-disruption resilience from 58.6 to 67.3 and worst-case resilience from 46.9 to 57.5 across four failure scenarios in the calibration run.",
    relatedIds: ["resilience", "stress-testing", "single-points-of-failure", "satellite-distribution"],
  },
  {
    id: "operations-control",
    term: "Operations Control",
    category: "method",
    definition:
      "Operations Control is the workspace where you run and manage an infrastructure network over simulated time instead of only designing or analysing it.",
    whyItMatters:
      "Real space systems must balance coverage, power, maintenance, and limited communication capacity while events happen over hours and days.",
    inConflux:
      "Operations Control reuses the same simulation engine, 3D viewport, orbital model, network graph, and failure system as the rest of CONFLUX. Operational actions are typed simulation events executed on simulated time.",
    example:
      "Scheduling a ground-station maintenance window takes that station offline during the window, removes its links, and changes route demand at the same simulation time.",
    relatedIds: ["mission-planning", "resource-allocation", "maintenance-scheduling"],
  },
  {
    id: "mission-planning",
    term: "Mission planning",
    category: "method",
    definition:
      "A mission is a set of measurable objectives, constraints, and success and failure conditions that is evaluated against actual simulation data.",
    whyItMatters:
      "Clear success conditions turn an operational goal into something testable, such as keeping demand served above a threshold while power stays usable.",
    inConflux:
      "Mission evaluations use recorded operational telemetry, current network metrics, and scheduled events. A mission is never marked successful because a completion button was pressed.",
    example:
      "A 72-hour communications mission can require demand served of at least 55 percent, network availability of at least 75 percent, and no more than two failed scheduled events.",
    relatedIds: ["operations-control", "resource-allocation"],
  },
  {
    id: "maintenance-scheduling",
    term: "Maintenance scheduling",
    category: "method",
    definition:
      "Maintenance scheduling plans when an asset goes offline for servicing while accounting for budget, duration, concurrency limits, and network dependencies.",
    whyItMatters:
      "Maintenance keeps infrastructure reliable, but taking a station or satellite offline can remove links and raise unserved demand if alternatives are not ready.",
    inConflux:
      "The maintenance preview shows station dependencies and alternatives and can test an immediate window in an isolated engine copy. Live preconditions are revalidated when any scheduled window executes; at most two windows can be active at once.",
    example:
      "Taking one station offline may be safe if other visible stations cover its connected satellites, but simultaneous windows at several stations can isolate demand.",
    relatedIds: ["operations-control", "resource-allocation"],
  },
  {
    id: "orbital-object-classification",
    term: "Orbital object classification",
    category: "orbit",
    definition:
      "Orbital object classification groups cataloged objects as active satellites, inactive satellites, rocket bodies, cataloged debris or other objects.",
    whyItMatters:
      "Different object types have different roles, lifetimes and operational status. Misclassifying debris as an active satellite would distort population and congestion analysis.",
    inConflux:
      "Classification comes from the named source group (for example a CelesTrak group query) or a curated catalog grouping. Orbital elements are never used to infer operational status. Hypothetical objects and simulated fragments are separate categories that are never mixed into real catalog records.",
    example:
      "A CelesTrak rocket-bodies group query labels its records as rocket bodies; the same orbital elements without that source grouping would not justify calling an object a rocket body.",
    relatedIds: ["orbital-population", "orbital-debris", "orbital-altitude"],
  },
  {
    id: "orbital-population",
    term: "Orbital population",
    category: "measurement",
    definition:
      "Orbital population is the count of objects in a chosen orbital region or dataset, grouped by object category or orbital parameters.",
    whyItMatters:
      "Population patterns show where infrastructure and debris are concentrated, but a large object count does not by itself measure collision risk.",
    inConflux:
      "Population summaries are CALCULATED from the currently loaded real catalog objects, hypothetical objects and simulated fragments. If a source group is sampled or capped, CONFLUX displays that limitation and never presents sample counts as a complete census of Earth orbit.",
    example:
      "The Orbital Environment tab shows region and category counts for the loaded objects, and states whether the loaded dataset is a sampled subset.",
    relatedIds: ["orbital-density", "orbital-object-classification", "orbital-debris"],
  },
  {
    id: "orbital-density",
    term: "Orbital density (modeled)",
    category: "measurement",
    definition:
      "CONFLUX orbital density is the number of loaded objects with a usable orbit in a defined mean-altitude shell divided by the shell's modeled spherical volume.",
    whyItMatters:
      "Density makes congestion patterns visible across altitude and inclination bands. Because the measure is an object count per shell volume, it is a transparent bookkeeping quantity, not spatial flux or collision probability.",
    inConflux:
      "Density uses fixed 50:50 altitude shells, 15° inclination bands and 10° × 15° cells. Every count and definition is shown with the loaded dataset and any sampling limitation. Missing orbital geometry is excluded and counted explicitly.",
    example:
      "Ten objects in a shell of one billion km³ is 0.01 objects per million km³. The number is an educational measure, not an operational collision-risk indicator.",
    relatedIds: ["orbital-population", "orbital-altitude", "orbital-debris"],
  },
  {
    id: "orbital-debris",
    term: "Orbital debris",
    category: "orbit",
    definition:
      "Orbital debris means non-functional artificial objects or fragments in orbit, including derelict satellites, spent rocket bodies and breakup fragments.",
    whyItMatters:
      "Debris remains in orbit for years to centuries depending on altitude and can damage operating spacecraft. It also changes the long-term environment future missions depend on.",
    inConflux:
      "Real cataloged debris is loaded only from reliable source groups such as CelesTrak debris queries; physical dimensions and mass are shown as unavailable unless a reliable source supplies them. Hypothetical debris events and cascade fragments are generated deterministically by a seeded model and are clearly labeled SIMULATED, never historical events.",
    example:
      "A simulated breakup in LEO creates fragments on varied elliptical orbits; some have perigee low enough to re-enter and are discarded with that fact recorded in the event.",
    relatedIds: ["orbital-object-classification", "debris-mitigation", "long-term-orbital-sustainability"],
  },
  {
    id: "conjunction-screening",
    term: "Conjunction screening",
    category: "method",
    definition:
      "A conjunction is a predicted close approach between two orbital objects within a chosen time interval and distance threshold. It is not a collision.",
    whyItMatters:
      "Screening identifies pairs worth attention so analysts can examine encounter geometry. A geometric close approach alone cannot tell you the probability of collision without covariance and uncertainty information.",
    inConflux:
      "CONFLUX selects candidate pairs using conservative radial-interval broad-phase filtering, propagates both objects at consistent times (SGP4 for real catalog objects, two-body Kepler for hypothetical objects and fragments), finds local separation minima by coarse sampling, refines each minimum with golden-section search, and reports miss distance and relative velocity. Results are labeled geometric conjunction screening only, with no collision probability and no operational assessment.",
    example:
      "Two objects passing within 8 km at 11 km/s in the screened interval are a modeled close approach; without covariance data CONFLUX does not calculate a collision probability for them.",
    relatedIds: ["miss-distance", "relative-velocity", "orbital-maneuver"],
  },
  {
    id: "relative-velocity",
    term: "Relative velocity",
    category: "orbit",
    definition:
      "Relative velocity is the vector difference between two objects' velocities at the same time; its magnitude is the relative speed.",
    whyItMatters:
      "A small miss distance at high relative speed means the objects pass quickly, and even tiny objects carry substantial kinetic energy at orbital speeds. Relative velocity also describes how the encounter geometry evolves.",
    inConflux:
      "At every sampled or refined closest-approach time, CONFLUX propagates both objects to that exact time and computes relative velocity in the common ECI frame. The value is a CALCULATED geometric quantity.",
    example:
      "Two satellites in similar LEO orbits may have a relative speed of a few hundred m/s, while a head-on or high-crossing-angle encounter can exceed 10 km/s.",
    relatedIds: ["conjunction-screening", "miss-distance"],
  },
  {
    id: "miss-distance",
    term: "Miss distance",
    category: "measurement",
    definition:
      "Miss distance is the minimum modeled distance between the centers of two objects at their closest approach within the screened interval.",
    whyItMatters:
      "It summarizes how close two trajectories come in the chosen model. It is a geometric result that depends on element age, propagation model, coordinate-frame assumptions and sampling resolution.",
    inConflux:
      "CONFLUX reports the refined minimum separation in meters and kilometers, together with data freshness and propagation validity. The screening threshold is a search bound, not a safety standard, and public GP data lacks covariance for a probability estimate.",
    example:
      "A calculated miss distance of 2.4 km means the modeled center separation reached 2.4 km; it does not mean the real objects are certain to pass 2.4 km apart or to collide.",
    relatedIds: ["conjunction-screening", "relative-velocity"],
  },
  {
    id: "orbital-maneuver",
    term: "Collision avoidance maneuver (modeled)",
    category: "method",
    definition:
      "An avoidance maneuver is a planned velocity change or orbital-element adjustment intended to alter an object's future trajectory and increase its modeled separation from another object.",
    whyItMatters:
      "Maneuvers can reduce close-approach distance but consume propellant, change orbital timing and coverage, and require time and operational approval. Avoidance planning is an engineering tradeoff, not a simple button.",
    inConflux:
      "The Collision Avoidance Laboratory applies a simplified impulsive change in the RTN frame (or small element adjustments) to the propagated state, then propagates the resulting orbit with a two-body model and recalculates closest approach over the same comparison interval. Resource use is an ASSUMED propellant estimate using user mass and specific impulse. Catalog records and saved designs are never modified; this is not operational maneuver planning.",
    example:
      "A small along-track Δv shortly before closest approach changes the orbital period and shifts the object's timing, which may increase the modeled miss distance at a propellant cost.",
    relatedIds: ["conjunction-screening", "miss-distance", "engineering-tradeoffs"],
  },
  {
    id: "debris-mitigation",
    term: "Debris mitigation",
    category: "design",
    definition:
      "Debris mitigation covers actions intended to limit new debris and reduce existing debris risk: responsible deployment, reliable end-of-life disposal, retirement practices and active debris removal.",
    whyItMatters:
      "Mitigation involves tradeoffs between debris reduction, active infrastructure, resource use and time. No single intervention removes all tradeoffs.",
    inConflux:
      "The Clean Up Earth's Orbit challenge evaluates mitigation strategies inside an isolated annual population accounting model with a clearly labeled hypothetical baseline. Active removal is modeled with capacity, lead time, success fraction and relative resource cost rather than making debris disappear instantly. Criteria and results are transparent model outputs, not policy requirements.",
    example:
      "Improving disposal compliance lowers derelict accumulation after the disposal delay; active removal can reduce modeled debris faster but consumes relative resource units and has a mission lead time.",
    relatedIds: ["orbital-debris", "long-term-orbital-sustainability", "orbital-maneuver"],
  },
  {
    id: "long-term-orbital-sustainability",
    term: "Long-term orbital sustainability",
    category: "method",
    definition:
      "Long-term orbital sustainability analysis explores how deployment, retirement, disposal, debris generation and removal assumptions shape the modeled orbital population over years or decades.",
    whyItMatters:
      "Today's infrastructure decisions can affect the orbital environment available to future missions. Simplified models help compare assumptions but are not forecasts of the real future.",
    inConflux:
      "CONFLUX uses a deterministic annual mean-field accounting model with region counts. It includes deployment, retirement, idealized disposal with delay, natural decay from lifetime assumptions, scenario-input debris generation and optional removal with lead time and resource cost. It excludes orbital propagation, collision feedback, drag details and many physical processes; its included/excluded lists and metric definitions are shown with every run.",
    example:
      "Four policy presets over the same 20-year hypothetical baseline can be compared component by component; CONFLUX does not produce a single universal sustainability score.",
    relatedIds: ["debris-mitigation", "orbital-population", "orbital-debris"],
  },
  {
    id: "autonomous-systems",
    term: "Autonomous systems",
    category: "design",
    definition:
      "An autonomous system observes its environment, evaluates conditions against objectives and constraints, selects an action, and acts with limited or supervised human intervention.",
    whyItMatters:
      "Space infrastructure often operates with delayed communication and many interacting assets. Autonomy can shorten response time, but it must remain bounded by explicit safety rules, capabilities, and authorization.",
    inConflux:
      "CONFLUX Phase 14 models autonomous agents as deterministic simulated entities. Agents observe actual simulation state, use typed messages over modeled links, and submit approved actions through existing simulation and operations controls. They are not real spacecraft autonomy.",
    example:
      "A satellite operations agent sees that power reserve fell below its threshold, requests recovery, and reports the condition to the network coordination agent.",
    relatedIds: ["multi-agent-systems", "decision-policies", "human-oversight"],
  },
  {
    id: "multi-agent-systems",
    term: "Multi-agent systems",
    category: "design",
    definition:
      "A multi-agent system is a set of software or simulated agents that each observe part of an environment and coordinate through communication or shared rules.",
    whyItMatters:
      "No single agent has complete information or control. Coordination lets specialist agents combine local observations while sharing limited links, tasks, and resources.",
    inConflux:
      "CONFLUX includes satellite operations, ground-station operations, network coordination, mission management, sustainability monitoring, and infrastructure recovery agents. Each type has fixed capabilities and operates on the same simulation state.",
    example:
      "A ground-station agent reports overload, the network agent considers allocation policy, and the mission agent checks which task is affected.",
    relatedIds: ["autonomous-systems", "distributed-decision-making", "coordination-protocols"],
  },
  {
    id: "distributed-decision-making",
    term: "Distributed decision-making",
    category: "method",
    definition:
      "Distributed decision-making occurs when separate agents choose actions using local observations and information received from others instead of one central controller.",
    whyItMatters:
      "Delayed or missing messages, conflicting local goals, and shared resources can make distributed decisions differ from a centralized optimum. Coordination rules must resolve conflicts deterministically.",
    inConflux:
      "Each CONFLUX agent runs its own deterministic observation, estimation, candidate generation, and policy selection cycle. A central conflict resolver then sorts proposed operational actions by action priority, risk, agent id, and target key to prevent overallocation and conflicting writes.",
    example:
      "Two agents may try to act on the same overloaded link in one cycle; the resolver lets the higher-priority action proceed and defers the other.",
    relatedIds: ["multi-agent-systems", "coordination-protocols", "fault-tolerance"],
  },
  {
    id: "coordination-protocols",
    term: "Coordination protocols",
    category: "method",
    definition:
      "A coordination protocol is an agreed set of message types, priorities, routing rules, and response behavior that agents use to exchange information and align actions.",
    whyItMatters:
      "Unstructured messaging can duplicate work or lose critical alerts. Typed messages and delivery rules make coordination inspectable and testable.",
    inConflux:
      "CONFLUX agents exchange typed messages such as STATUS_UPDATE, FAILURE_ALERT, RESOURCE_REQUEST, RESOURCE_ALLOCATION, MAINTENANCE_REQUEST, MISSION_ASSIGNMENT, ROUTE_REQUEST, ROUTE_UPDATE, RECOVERY_REQUEST, TASK_COMPLETED, and COORDINATION_PROPOSAL. Messages route over active modeled links, reserve link capacity, respect hop delay, and are revalidated at delivery time. Processed message ids are tracked to avoid duplicate handling.",
    example:
      "A satellite agent sends a STATUS_UPDATE; if the ground station is offline, no route exists and the message fails instead of delivering instantly.",
    relatedIds: ["multi-agent-systems", "communication-links", "distributed-decision-making"],
  },
  {
    id: "decision-policies",
    term: "Decision policies",
    category: "method",
    definition:
      "A decision policy is a rule that selects one action from the feasible actions an agent can take, using priorities, rules, or measurable objectives.",
    whyItMatters:
      "The same observations can lead to different decisions under different policies. Comparing policies under identical conditions shows tradeoffs between efficiency, continuity, resilience, and communication service.",
    inConflux:
      "CONFLUX implements rule-based, priority-based, utility-based, and cooperative policies. The utility-based policy scores candidates with U = w₁P + w₂R + w₃C − w₄K using normalized contributions from 0 to 1. Every decision records its trigger, observations, constraints, candidates, scores, selection reason, expected result, and actual result.",
    example:
      "A resource-efficiency policy may avoid changing allocation when demand is served, while a resilience-first policy may act earlier to protect spare capacity.",
    relatedIds: ["autonomous-systems", "resource-allocation", "bounded-policy-adaptation"],
  },
  {
    id: "human-oversight",
    term: "Human oversight",
    category: "method",
    definition:
      "Human oversight is the ability of a person to set autonomy boundaries, approve or reject proposed actions, pause or disable agents, and override decisions.",
    whyItMatters:
      "Autonomous systems should not be unrestricted. High-impact and irreversible actions need clear authorization, and human interventions must be recorded for accountability.",
    inConflux:
      "CONFLUX provides four autonomy levels from Monitoring Only to Constrained Autonomy, configured approval rules, an approval center, per-agent and global pause controls, autonomy disable, and recorded overrides. Restricted actions always require approval and unsupported restricted actions never execute. All human interventions appear in the decision history and audit log.",
    example:
      "At Level 3, an agent may reallocate moderate-risk demand automatically but must wait for a human before deactivating infrastructure.",
    relatedIds: ["autonomy-levels", "autonomous-systems", "decision-policies"],
  },
  {
    id: "autonomy-levels",
    term: "Autonomy levels",
    category: "method",
    definition:
      "Autonomy levels define how much a system may do without direct human confirmation, from observation only to bounded action within configured constraints.",
    whyItMatters:
      "More autonomy can shorten response time but reduces direct human control. Clear levels let operators choose an appropriate balance for each mission and environment.",
    inConflux:
      "CONFLUX defines Level 1 Monitoring Only, Level 2 Recommendation, Level 3 Supervised Autonomy, and Level 4 Constrained Autonomy. Actions have low, moderate, high-impact, or restricted risk classes. At every level restricted actions need approval; unsupported restricted actions never execute.",
    example:
      "In a restricted communications environment, Level 1 agents can still observe and report but cannot execute operational changes.",
    relatedIds: ["human-oversight", "decision-policies", "bounded-policy-adaptation"],
  },
  {
    id: "fault-tolerance",
    term: "Fault tolerance",
    category: "design",
    definition:
      "Fault tolerance is the ability of a system to keep providing useful service or recover when components fail, links drop, or communication is delayed.",
    whyItMatters:
      "Space infrastructure fails in ways that can cascade: one lost satellite increases load on others, and a lost station can disconnect coordination paths.",
    inConflux:
      "CONFLUX agents observe actual failures in the simulation, may send alerts and recovery requests through surviving links, and can propose only actions supported by existing simulation controls. Recovery agents cannot repair failures the simulation does not model as repairable. Infrastructure recovery and network metrics are recalculated by the engine after each approved event.",
    example:
      "When a satellite goes offline, other satellites may carry more traffic; agents observe the new loading and can shed nonessential demand or request recovery where modeled.",
    relatedIds: ["resilience", "multi-agent-systems", "distributed-decision-making"],
  },
  {
    id: "bounded-policy-adaptation",
    term: "Bounded policy adaptation",
    category: "method",
    definition:
      "Bounded policy adaptation is a controlled deterministic adjustment of policy preferences based on recorded outcomes within fixed limits and a baseline.",
    whyItMatters:
      "Policy preferences may need to move after repeated outcomes, but opaque self-modification or changing safety rules would be unpredictable and unacceptable in safety-relevant systems.",
    inConflux:
      "CONFLUX adaptation is optional and deterministic. It only nudges utility weights and risk tolerance toward the configured baseline within bounds, records a readable explanation, is measurable, and can be reset. It never changes capabilities, allowed actions, autonomy level, or authorization rules and is not machine learning.",
    example:
      "After repeated failed actions, an agent may slightly increase caution toward its base risk tolerance; resetting adaptation restores the configured policy exactly.",
    relatedIds: ["decision-policies", "human-oversight", "engineering-tradeoffs"],
  },
];

export const INTERFACE_EXPLANATIONS: readonly InterfaceExplanation[] = [
  {
    id: "viewport",
    label: "3D Earth viewport",
    whatItIs: "The interactive 3D scene showing Earth, satellites, orbits, stations, and links.",
    whatItDoes: "Drag to orbit the camera; scroll or pinch to zoom; click a node, link, or orbit path to select it. Use the reset camera view button next to ? to smoothly re-center the globe.",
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
    whatItIs: "A live scrubber showing simulated elapsed time, a playhead, and event markers.",
    whatItDoes: "Shows when events occurred during the run. Drag it, or focus it and use the arrow keys, to reposition the simulation at another fixed step.",
    whyItMatters: "It links events to the simulation time at which they happened and lets you inspect the network at any timestamp in the scenario.",
    simulationEffect:
      "Scrubbing pauses playback and recalculates the state at the target timestamp: orbital positions, visible links, outages, metrics, and event history. Forward scrubs step the engine; backward scrubs rebuild the scenario and replay recorded user events. Scheduled scenario events fire on their scheduled steps.",
    terminology: ["simulated time", "event history"],
    conceptIds: ["baseline-performance"],
  },
  {
    id: "layer-controls",
    label: "Layers control",
    whatItIs: "A popover with fourteen visualization layers for the 3D scene.",
    whatItDoes: "Toggles Earth, atmosphere, orbits, markers, links, connectivity, coverage, failed infrastructure, environmental effects, disconnected components, degraded coverage areas, congested orbital regions, and analysis overlays.",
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
    whatItIs: "The tab that shows the selected satellite, ground station, link, or orbit-path satellite and the disruption workflow.",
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
    whatItIs: "The Experiments page with baseline, disruption, design, and advanced multi-stage scenario tracks.",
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
  {
    id: "scenario-panel",
    label: "Advanced scenario panel",
    whatItIs: "The Inspect-tab section shown for advanced multi-stage scenarios.",
    whatItDoes: "Shows what is happening, live objectives, the scenario event timeline, intervention controls, results summary, performance comparison, and congestion indicators when modeled.",
    whyItMatters: "It connects each scenario stage to its measurable consequences and to the real actions you can take.",
    simulationEffect:
      "Reads the live engine state. Buttons inside it call normal store actions (restore, capacity update, demand change, scenario reload with options) or switch tabs; every simulation change is a real typed event recorded in history.",
    terminology: ["objective", "intervention", "results summary"],
    conceptIds: ["advanced-scenarios", "resilience"],
  },
  {
    id: "scenario-timeline",
    label: "Scenario event timeline",
    whatItIs: "A chronological simulated-time list of scenario events, active disruptions, recoveries, user interventions, and completion.",
    whatItDoes: "Shows scheduled events as pending until fired, labels scenario vs user vs automatic sources, and lists currently active effects with their end times.",
    whyItMatters: "It separates original scenario progression from your modifications and makes event order and recovery timing inspectable.",
    simulationEffect:
      "Read-only history from the engine event log and scenario run state. It is not a scrubber because CONFLUX does not reconstruct past simulation states.",
    terminology: ["simulated time", "scenario event", "intervention"],
    conceptIds: ["advanced-scenarios"],
  },
  {
    id: "scenario-congestion",
    label: "Orbital congestion overview",
    whatItIs: "The orbital density and plane-occupancy indicator panel for the congestion scenario.",
    whatItDoes: "Displays region density, busiest plane occupancy, flagged regions, user-defined thresholds, optional 3D shells, and orbital population restart controls.",
    whyItMatters: "It lets you inspect distribution tradeoffs and threshold sensitivity without confusing density with collision risk.",
    simulationEffect:
      "Indicators are recalculated from the live satellites. Threshold changes and shell visibility are presentation only. Applying a new orbital population restarts the registered scenario through loadScenario and resets the clock and events.",
    terminology: ["altitude shell", "density", "plane occupancy"],
    conceptIds: ["orbital-congestion"],
  },
  {
    id: "scenario-results",
    label: "Scenario results summary",
    whatItIs: "The completion summary for an advanced scenario.",
    whatItDoes: "Reports initial condition, major disruptions, lowest observed performance, final condition, unserved demand, disconnected infrastructure, recovery performance, important bottlenecks, and objective outcomes.",
    whyItMatters: "It summarizes what happened using existing metrics and transparent criteria instead of an arbitrary success score.",
    simulationEffect:
      "Derived from recorded engine metrics, event history, scenario run observations, and the existing bottleneck analysis. It does not change simulation state.",
    terminology: ["baseline", "recovery", "objective threshold"],
    conceptIds: ["advanced-scenarios", "bottlenecks", "baseline-performance"],
  },
  {
    id: "intelligence-workspace",
    label: "Infrastructure Intelligence workspace",
    whatItIs: "The workspace with Overview, Dependency Explorer, Vulnerability Assessment, Stress Testing, and optional Network Topology tabs.",
    whatItDoes: "Analyzes the active simulation's infrastructure structure, dependencies, vulnerabilities, and hypothetical failures, and tests evidence-based recommendations in isolated copies.",
    whyItMatters: "It explains why the network is vulnerable and what could help, using calculations from the existing simulation models rather than a generic dashboard score.",
    simulationEffect: "Read-only analysis. Stress tests and recommendation tests clone state and never mutate the active simulation or saved configurations. Layer toggles change presentation only.",
    terminology: ["dependency", "criticality", "stress test", "isolated copy"],
    conceptIds: ["infrastructure-dependencies", "vulnerability-assessment", "stress-testing"],
  },
  {
    id: "intelligence-dependency-explorer",
    label: "Dependency Explorer",
    whatItIs: "An inspector for one selected infrastructure component's dependency relationships.",
    whatItDoes: "Shows direct links, operational ground-access routes, alternative routes, dependent satellites or stations, shared bottleneck links, and sampled regions served.",
    whyItMatters: "It makes indirect dependencies visible: which satellites depend on a station, which regions rely on a satellite, and which nodes share a bottleneck.",
    simulationEffect: "Reads the dependency analysis of the current snapshot. It does not change the simulation.",
    terminology: ["operational dependency", "alternative route", "shared bottleneck"],
    conceptIds: ["infrastructure-dependencies", "network-centrality"],
  },
  {
    id: "intelligence-vulnerability-panel",
    label: "Vulnerability Assessment panel",
    whatItIs: "A severity-ordered list of current weaknesses with expandable evidence.",
    whatItDoes: "Shows each vulnerability's affected infrastructure, severity rationale, simulation evidence, why it exists, consequences, and mitigation ideas.",
    whyItMatters: "It connects every warning to concrete measurements and a documented threshold.",
    simulationEffect: "Read-only analysis of the current snapshot. Following a mitigation means using the existing editors or isolated Stress Testing.",
    terminology: ["severity", "evidence", "mitigation"],
    conceptIds: ["vulnerability-assessment", "single-points-of-failure"],
  },
  {
    id: "intelligence-stress-testing-panel",
    label: "Stress Testing panel",
    whatItIs: "A hypothetical what-if runner with single, multiple, regional, percentage, capacity, and demand tests.",
    whatItDoes: "Runs tests in isolated copies with progress and cancel controls, compares before and after metrics, and shows supported failure-propagation stages.",
    whyItMatters: "It tests vulnerability hypotheses with the actual engine models before you change the running scenario.",
    simulationEffect: "Never mutates the active simulation. Results are snapshot findings at the current simulated time; batches enforce a visible case limit.",
    terminology: ["isolated copy", "baseline comparison", "failure propagation"],
    conceptIds: ["stress-testing", "failure-propagation"],
  },
  {
    id: "intelligence-topology-view",
    label: "Network Topology view",
    whatItIs: "An optional deterministic graph view of satellites, stations, active/degraded/failed links, and components.",
    whatItDoes: "Shows network structure separately from geographic positions, reports topology metrics, and lets you select nodes to inspect them.",
    whyItMatters: "Orbital and geographic views hide graph structure. A topology view makes fragmentation, bridges, and clusters easy to see.",
    simulationEffect: "Presentation only, synchronized with the live snapshot. Layout coordinates are deterministic diagram positions, not orbital or ground coordinates.",
    terminology: ["node", "edge", "connected component", "bridge"],
    conceptIds: ["network-fragmentation", "articulation-points", "network-centrality"],
  },
  {
    id: "design-workspace",
    label: "Engineering Design Laboratory",
    whatItIs: "A five-stage workspace for designing custom space infrastructure with the existing simulation engines.",
    whatItDoes: "Lets you define objectives and constraints, build satellites and ground stations, configure orbits and network settings, evaluate and optimize in isolation, test disruptions, and compare saved reports.",
    whyItMatters: "It turns CONFLUX from inspecting fixed scenarios into an engineering environment where you construct a system from an objective and budget and measure its real modeled performance.",
    simulationEffect: "Edits change only the working design draft. Evaluation and optimization run in isolated engines and never mutate the active simulation. Nothing is saved until you click Save design.",
    terminology: ["design draft", "isolated evaluation", "design fingerprint", "optimizer proposal"],
    conceptIds: ["constellation-design", "design-validation", "engineering-tradeoffs", "multi-objective-optimization"],
  },
  {
    id: "design-scene",
    label: "3D design preview",
    whatItIs: "A 3D Earth view dedicated to the current design draft, with its own preview time slider.",
    whatItDoes: "Draws satellite positions, orbit tracks, ground stations, active links, and optional coverage computed by the orbital and network models at the selected preview time. It distinguishes existing, added, modified, and proposed infrastructure.",
    whyItMatters: "Design edits are easier to understand when geometry, distribution, and network links are visible, especially orbital planes and ground-station placement.",
    simulationEffect: "Presentation only, driven by the draft design and preview time; it never reads or writes the active simulation state. Layer controls change visibility only.",
    terminology: ["preview time", "plane", "existing/added/modified", "proposed overlay"],
    conceptIds: ["constellation-design", "orbital-plane-selection", "ground-station-placement"],
  },
  {
    id: "design-objectives",
    label: "Objectives and constraints editor",
    whatItIs: "Controls for the design name, primary objective, target regions, coverage definition, objective importance, budget, cost model, and constraints.",
    whatItDoes: "Sets what the design should accomplish and what acceptance gates apply. Shows cost, remaining budget, capacity, inventory, and live violations.",
    whyItMatters: "Performance numbers are only meaningful against explicit objectives and constraints; tradeoffs stay visible instead of being hidden in one score.",
    simulationEffect: "Edits update the draft design and its fingerprint. Constraints are never adjusted silently to make an evaluation pass.",
    terminology: ["coverage objective", "balanced design", "constraint", "relative budget"],
    conceptIds: ["multi-objective-optimization", "resource-allocation", "design-validation"],
  },
  {
    id: "design-infrastructure-editor",
    label: "Satellite and ground-station editors",
    whatItIs: "Inventory lists and detail forms for satellites and ground stations in the draft.",
    whatItDoes: "Adds, removes, duplicates, renames, and configures satellite categories, capacity, range, and power; configures ground station coordinates, elevation, capacity, range, and status; supports 3D globe and map placement.",
    whyItMatters: "These are the concrete engineering choices that determine coverage, connectivity, capacity, resilience, and cost.",
    simulationEffect: "Validated edits change only the draft design. Invalid values are rejected with a message and the draft is unchanged.",
    terminology: ["satellite category", "ground station placement", "capacity", "unsaved draft"],
    conceptIds: ["constellation-design", "ground-station-placement", "communication-capacity-planning"],
  },
  {
    id: "design-orbit-editor",
    label: "Orbital configuration editor",
    whatItIs: "A form for the selected satellite's circular orbital parameters and presets.",
    whatItDoes: "Edits altitude or semi-major axis, inclination, RAAN, and initial orbital anomaly, and displays calculated period and speed. Eccentricity and argument of periapsis are disabled with an explanation.",
    whyItMatters: "Orbital geometry determines where a satellite can see and how often, and plane choices decide regional coverage and resilience.",
    simulationEffect: "Orbit edits update the draft and are propagated by the real two-body circular-orbit model. The engine does not support elliptical orbits; eccentricity must be 0.",
    terminology: ["semi-major axis", "inclination", "RAAN", "mean anomaly", "circular orbit limit"],
    conceptIds: ["orbital-plane-selection", "satellite-distribution", "orbital-inclination", "orbital-altitude"],
  },
  {
    id: "design-validation",
    label: "Design validation panel",
    whatItIs: "A checklist of structural, budget, count, and capacity gates, plus a summary of measured performance gates.",
    whatItDoes: "Explains blocking configuration issues before evaluation and lists every constraint check with actual and target values in the report.",
    whyItMatters: "It keeps invalid designs from producing misleading scores and makes every failed requirement explicit.",
    simulationEffect: "Read-only checks against the current draft. Unmet gates are reported as violations and never auto-corrected.",
    terminology: ["constraint violation", "acceptance gate", "invalid report"],
    conceptIds: ["design-validation", "resilience-requirements", "resource-allocation"],
  },
  {
    id: "design-optimizer",
    label: "Design optimizer panel",
    whatItIs: "A constraint-aware heuristic search over candidate changes to the draft design.",
    whatItDoes: "Evaluates deterministic candidate actions with the real simulation and disruption models, shows progress and evaluation limits, and reports a best-found proposal with measured improvements and tradeoffs.",
    whyItMatters: "It demonstrates systematic design improvement and constraint handling while keeping the engineer in control of the final choice.",
    simulationEffect: "Runs in an isolated worker; never overwrites the draft without explicit Accept. Accept applies only if the draft still matches the optimizer baseline. The result is best-found, not a proof of global optimality.",
    terminology: ["greedy search", "local search", "evaluation limit", "best-found proposal"],
    conceptIds: ["multi-objective-optimization", "optimization", "engineering-tradeoffs", "design-validation"],
  },
  {
    id: "design-report",
    label: "Design evaluation report",
    whatItIs: "A structured, measured report for one evaluated design fingerprint.",
    whatItDoes: "Shows inventory, orbital configuration, costs, objectives, coverage, network capacity, resilience, disruption side-by-side results, constraint checks, vulnerabilities, suggestions, conditions, and limitations.",
    whyItMatters: "It explains why a design performed as it did using actual calculated values and supports later comparison.",
    simulationEffect: "Generated from an isolated evaluation. Saving a report persists it separately; editing the design marks the report stale until re-evaluated.",
    terminology: ["design fingerprint", "evaluation conditions", "stale report", "measured result"],
    conceptIds: ["design-validation", "resilience-requirements", "engineering-tradeoffs"],
  },
  {
    id: "design-comparison",
    label: "Design comparison panel",
    whatItIs: "A side-by-side chart, table, and disruption comparison of two saved reports.",
    whatItDoes: "Compares cost, coverage, connectivity, capacity, resilience, redundancy, disruption performance, and vulnerabilities, and lists measured advantages and tradeoffs.",
    whyItMatters: "Alternatives should be compared under equivalent conditions without hiding tradeoffs behind one score.",
    simulationEffect: "Reads stored reports only and flags differences in evaluation conditions. No designs or simulations are changed.",
    terminology: ["equivalent conditions", "delta", "advantage", "tradeoff"],
    conceptIds: ["multi-objective-optimization", "engineering-tradeoffs", "resource-allocation"],
  },
  {
    id: "design-challenges",
    label: "Design challenges panel",
    whatItIs: "Four structured engineering challenges with fixed starting conditions and measurable criteria.",
    whatItDoes: "Provides objectives, initial states, constraints, evaluation criteria, hints, completion conditions, and post-challenge explanations, and evaluates criteria from the real report.",
    whyItMatters: "Open-ended exploration becomes concrete engineering practice when objectives and completion conditions are explicit.",
    simulationEffect: "Starting a challenge replaces the current draft with a new unsaved baseline for that challenge. Completion is measured from evaluation reports against fixed challenge rules.",
    terminology: ["challenge criteria", "initial conditions", "completion", "debrief"],
    conceptIds: ["constellation-design", "resilience-requirements", "engineering-tradeoffs", "design-validation"],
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
  "constellation-design",
  "orbital-plane-selection",
  "satellite-distribution",
  "ground-station-placement",
  "communication-capacity-planning",
  "resource-allocation",
  "multi-objective-optimization",
  "engineering-tradeoffs",
  "design-validation",
  "resilience-requirements",
];

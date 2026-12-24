/**
 * First-time introduction content for Real-World Space. Explains foundational
 * concepts before technical details; advanced details stay expandable.
 */

export interface RealWorldIntroStep {
  id: string;
  title: string;
  summary: string;
  detail: string;
  label: "REAL DATA" | "CALCULATED" | "SIMULATED" | "ASSUMED";
}

export const REAL_WORLD_INTRO_STEPS: readonly RealWorldIntroStep[] = [
  {
    id: "catalog",
    title: "What an orbital catalog contains",
    summary:
      "A public catalog lists tracked objects with an identifier, a name and a set of orbital elements measured or estimated at a specific moment.",
    detail:
      "CONFLUX starts with a small catalog of real objects from CelesTrak GP data: space stations, navigation, weather, Earth-observation, science and communication satellites. Each record keeps its source, retrieval time and original fields.",
    label: "REAL DATA",
  },
  {
    id: "calculated",
    title: "Positions are calculated, not measured live",
    summary:
      "CONFLUX does not receive a live tracking feed. It calculates where each satellite should be at the time you choose.",
    detail:
      "The catalog gives orbital elements; an orbital model turns them into a position and velocity. Labels distinguish REAL DATA (sourced elements), CALCULATED (SGP4 positions, altitude, period, coverage), SIMULATED (the CONFLUX engine) and ASSUMED (hypothetical capability or station parameters).",
    label: "CALCULATED",
  },
  {
    id: "epoch",
    title: "Why orbital data has an epoch",
    summary:
      "The epoch is the time the orbital elements describe. The further you move from it, the less accurate the prediction becomes.",
    detail:
      "Each record shows its element epoch and retrieval time. Freshness is labeled Current (≤2 h), Aging (≤72 h) or Stale (>72 h). CONFLUX warns after 7 days from epoch and will not propagate elements older than 30 days. Cached or bundled offline data is labeled separately from fresh network data.",
    label: "REAL DATA",
  },
  {
    id: "sgp4",
    title: "What SGP4 does",
    summary:
      "SGP4 (Simplified General Perturbations 4) is a standard model for propagating Earth-orbiting satellite elements, including drag and Earth oblateness effects.",
    detail:
      "CONFLUX uses satellite.js 6.0.2, a maintained SGP4 implementation. SGP4 returns positions in the TEME frame. CONFLUX converts them explicitly to Earth-fixed coordinates and the 3D scene. SGP4 is an approximation: it does not model every perturbation, maneuver or operational event.",
    label: "CALCULATED",
  },
  {
    id: "operational",
    title: "Public orbital data does not reveal operational status",
    summary:
      "A satellite's public elements do not tell you whether it is healthy, what it is communicating, how much power it has, or whether it is in use.",
    detail:
      "Public catalogs describe orbital motion. They do not provide operational condition, communication capacity, mission priority, internal failures or actual network links. CONFLUX never invents those properties for real satellites. If you want to test a hypothetical network, you assign labeled ASSUMED capabilities in Digital Twin Mode.",
    label: "REAL DATA",
  },
  {
    id: "twin",
    title: "How Digital Twin Mode differs from real operations",
    summary:
      "Digital Twin Mode is an isolated CONFLUX simulation initialized from real orbital geometry with hypothetical assumptions.",
    detail:
      "It converts real elements into equivalent circular orbits for the existing CONFLUX engine, adds ASSUMED communication, power and ground-station parameters, and lets you introduce simulated disruptions. It does not modify the catalog, saved designs, saved scenarios or your default simulation. Results are SIMULATED outcomes for a hypothetical system, never measurements of real satellite operations.",
    label: "SIMULATED",
  },
];

export const REAL_WORLD_INTRO_STORAGE_KEY = "conflux.real-world.intro.v1";

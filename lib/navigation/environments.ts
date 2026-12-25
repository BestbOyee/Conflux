/**
 * Phase 15 unified environment navigation model.
 *
 * Four primary environments replace the previous flat list of workspaces:
 * Simulation, Engineering, Intelligence, and Explore. Each environment exposes
 * contextual tools (sub-navigation) that reuse the existing workspace
 * components instead of duplicating application logic.
 *
 * This module is presentation metadata only. It never changes simulation
 * state, saved designs, saved scenarios, or tutorial progress.
 */

import type { WorkspaceMode } from "@/types/interface";

export type EnvironmentId = "simulation" | "engineering" | "intelligence" | "explore";

export type EngineeringToolId = "designer" | "planner" | "optimization";
export type IntelligenceSectionId = "analysis" | "resilience" | "autonomy";
export type ExploreSectionId = "real-world" | "sustainability" | "academy";
export type AcademyViewId = "academy" | "experiments";

export interface EnvironmentDefinition {
  id: EnvironmentId;
  label: string;
  href: string;
  purpose: string;
  shortPurpose: string;
}

export const ENVIRONMENTS: readonly EnvironmentDefinition[] = [
  {
    id: "simulation",
    label: "Simulation",
    href: "/simulation",
    purpose: "Explore and manipulate the interconnected space infrastructure network.",
    shortPurpose: "Live 3D network, scenarios, disruptions, and inspection.",
  },
  {
    id: "engineering",
    label: "Engineering",
    href: "/engineering",
    purpose: "Design, configure, optimize, and operate space infrastructure.",
    shortPurpose: "Designer, operations planner, and optimization laboratory.",
  },
  {
    id: "intelligence",
    label: "Intelligence",
    href: "/intelligence",
    purpose: "Understand system behavior, find vulnerabilities, and evaluate automated decisions.",
    shortPurpose: "System analysis, resilience, and autonomous systems.",
  },
  {
    id: "explore",
    label: "Explore",
    href: "/explore",
    purpose: "Connect real-world space infrastructure with sustainability and applied learning.",
    shortPurpose: "Real catalog, sustainability, Academy, and experiments.",
  },
] as const;

export interface EnvironmentToolDefinition<TId extends string> {
  id: TId;
  label: string;
  shortLabel: string;
  description: string;
  tutorialId?: string;
}

export const ENGINEERING_TOOLS: readonly EnvironmentToolDefinition<EngineeringToolId>[] = [
  {
    id: "designer",
    label: "Infrastructure Designer",
    shortLabel: "Designer",
    description:
      "Create satellites, ground stations, orbits, power and communication settings, and evaluate draft designs in isolation.",
  },
  {
    id: "planner",
    label: "Mission and Operations Planner",
    shortLabel: "Planner",
    description:
      "Define missions, schedule operational events, manage assets, maintenance, and communication resources over simulated time.",
  },
  {
    id: "optimization",
    label: "Optimization Laboratory",
    shortLabel: "Optimization",
    description:
      "Configure constraints, optimize candidate configurations, compare designs, and test resilience and cost tradeoffs.",
  },
] as const;

export const INTELLIGENCE_SECTIONS: readonly EnvironmentToolDefinition<IntelligenceSectionId>[] = [
  {
    id: "analysis",
    label: "System Analysis",
    shortLabel: "System Analysis",
    description:
      "Dependencies, connected components, critical infrastructure, vulnerabilities, topology, capacity, and coverage weaknesses.",
  },
  {
    id: "resilience",
    label: "Resilience and Risk",
    shortLabel: "Resilience",
    description:
      "Resilience metrics, bottlenecks, stress and comparison views, recovery performance, and explainable findings.",
    tutorialId: "nav-analysis",
  },
  {
    id: "autonomy",
    label: "Autonomous Systems",
    shortLabel: "Autonomy",
    description:
      "Agents, objectives, policies, coordination, task allocation, approvals, and decision histories.",
  },
] as const;

export const EXPLORE_SECTIONS: readonly EnvironmentToolDefinition<ExploreSectionId>[] = [
  {
    id: "real-world",
    label: "Real-World Space",
    shortLabel: "Real-World",
    description:
      "Public satellite catalog, SGP4 tracking, passes, data provenance, and isolated Digital Twin Mode.",
  },
  {
    id: "sustainability",
    label: "Space Sustainability",
    shortLabel: "Sustainability",
    description:
      "Orbital debris, congestion, conjunction screening, avoidance laboratory, and long-term sustainability models.",
  },
  {
    id: "academy",
    label: "Academy and Experiments",
    shortLabel: "Academy",
    description:
      "Guided tutorial missions, concept explanations, and open-ended guided experiments on the real tools.",
  },
] as const;

export const ACADEMY_VIEWS: readonly EnvironmentToolDefinition<AcademyViewId>[] = [
  {
    id: "academy",
    label: "Academy",
    shortLabel: "Academy",
    description: "Six guided missions with validated steps and saved progress.",
  },
  {
    id: "experiments",
    label: "Experiments",
    shortLabel: "Experiments",
    description: "Open-ended guided experiments that load registered scenarios.",
  },
] as const;

/** Canonical environment paths recognized by the recent-work store. */
export const CANONICAL_ENVIRONMENT_PATHS = ENVIRONMENTS.map((entry) => entry.href);

/** Legacy paths remain available for deep links and tutorial routes. */
export const LEGACY_ROUTE_MAP: Readonly<
  Record<string, { environment: EnvironmentId; canonicalHref: string; note: string }>
> = {
  "/design": {
    environment: "engineering",
    canonicalHref: "/engineering?tool=designer",
    note: "Opens the Engineering environment on Infrastructure Designer.",
  },
  "/operations": {
    environment: "engineering",
    canonicalHref: "/engineering?tool=planner",
    note: "Opens the Engineering environment on Mission and Operations Planner.",
  },
  "/analytics": {
    environment: "intelligence",
    canonicalHref: "/intelligence?section=resilience",
    note: "Analysis tabs open in Intelligence; optimization mode is reachable from Engineering.",
  },
  "/autonomy": {
    environment: "intelligence",
    canonicalHref: "/intelligence?section=autonomy",
    note: "Opens the Intelligence environment on Autonomous Systems.",
  },
  "/real-world": {
    environment: "explore",
    canonicalHref: "/explore?section=real-world",
    note: "Opens the Explore environment on Real-World Space.",
  },
  "/sustainability": {
    environment: "explore",
    canonicalHref: "/explore?section=sustainability",
    note: "Opens the Explore environment on Space Sustainability.",
  },
  "/academy": {
    environment: "explore",
    canonicalHref: "/explore?section=academy",
    note: "Opens the Explore environment on Academy and Experiments.",
  },
  "/experiments": {
    environment: "explore",
    canonicalHref: "/explore?section=academy&view=experiments",
    note: "Opens the Explore environment on the Experiments view.",
  },
};

export function isEnvironmentId(value: unknown): value is EnvironmentId {
  return value === "simulation" || value === "engineering" || value === "intelligence" || value === "explore";
}

export function parseEngineeringTool(value: unknown): EngineeringToolId | null {
  return value === "designer" || value === "planner" || value === "optimization" ? value : null;
}

export function parseIntelligenceSection(value: unknown): IntelligenceSectionId | null {
  return value === "analysis" || value === "resilience" || value === "autonomy" ? value : null;
}

export function parseExploreSection(value: unknown): ExploreSectionId | null {
  return value === "real-world" || value === "sustainability" || value === "academy" ? value : null;
}

export function parseAcademyView(value: unknown): AcademyViewId | null {
  return value === "academy" || value === "experiments" ? value : null;
}

/** Server-safe parsers for page search params (first value wins, with environment default). */
export function parseEngineeringToolParam(
  value: string | string[] | undefined,
): EngineeringToolId {
  const raw = Array.isArray(value) ? value[0] : value;
  return parseEngineeringTool(raw) ?? "designer";
}

export function parseIntelligenceSectionParam(
  value: string | string[] | undefined,
): IntelligenceSectionId {
  const raw = Array.isArray(value) ? value[0] : value;
  return parseIntelligenceSection(raw) ?? "analysis";
}

export function parseExploreSectionParam(
  value: string | string[] | undefined,
): ExploreSectionId {
  const raw = Array.isArray(value) ? value[0] : value;
  return parseExploreSection(raw) ?? "real-world";
}

export function parseAcademyViewParam(value: string | string[] | undefined): AcademyViewId {
  const raw = Array.isArray(value) ? value[0] : value;
  return parseAcademyView(raw) ?? "academy";
}

/**
 * Resolve the active primary environment for a pathname. Legacy routes map to
 * their owning environment. `/analytics` is shared: optimization mode belongs
 * to Engineering and analysis mode belongs to Intelligence.
 */
export function environmentForPathname(
  pathname: string,
  workspaceMode?: WorkspaceMode,
): EnvironmentId | null {
  if (pathname === "/" || pathname.length === 0) return null;
  if (pathname === "/simulation" || pathname.startsWith("/simulation/")) return "simulation";
  if (
    pathname === "/engineering" ||
    pathname.startsWith("/engineering/") ||
    pathname === "/design" ||
    pathname.startsWith("/design/") ||
    pathname === "/operations" ||
    pathname.startsWith("/operations/")
  ) {
    return "engineering";
  }
  if (pathname === "/analytics" || pathname.startsWith("/analytics/")) {
    return workspaceMode === "optimization" ? "engineering" : "intelligence";
  }
  if (
    pathname === "/intelligence" ||
    pathname.startsWith("/intelligence/") ||
    pathname === "/autonomy" ||
    pathname.startsWith("/autonomy/")
  ) {
    return "intelligence";
  }
  if (
    pathname === "/explore" ||
    pathname.startsWith("/explore/") ||
    pathname === "/real-world" ||
    pathname.startsWith("/real-world/") ||
    pathname === "/sustainability" ||
    pathname.startsWith("/sustainability/") ||
    pathname === "/academy" ||
    pathname.startsWith("/academy/") ||
    pathname === "/experiments" ||
    pathname.startsWith("/experiments/")
  ) {
    return "explore";
  }
  return null;
}

/** Default workspaceMode matched to an environment when switching via primary navigation. */
export function defaultWorkspaceModeForEnvironment(environment: EnvironmentId): WorkspaceMode {
  switch (environment) {
    case "simulation":
      return "simulation";
    case "engineering":
      return "design";
    case "intelligence":
      return "intelligence";
    case "explore":
      return "real-world";
  }
}

/** Canonical href for a primary environment with a specific contextual tool. */
export function environmentHref(
  environment: "engineering",
  tool: EngineeringToolId,
): string;
export function environmentHref(
  environment: "intelligence",
  section: IntelligenceSectionId,
): string;
export function environmentHref(
  environment: "explore",
  section: ExploreSectionId,
  view?: AcademyViewId,
): string;
export function environmentHref(environment: "simulation"): string;
export function environmentHref(
  environment: EnvironmentId,
  tool?: string,
  view?: string,
): string {
  switch (environment) {
    case "simulation":
      return "/simulation";
    case "engineering":
      return tool === undefined ? "/engineering" : `/engineering?tool=${tool}`;
    case "intelligence":
      return tool === undefined ? "/intelligence" : `/intelligence?section=${tool}`;
    case "explore": {
      const params = new URLSearchParams();
      if (tool !== undefined) params.set("section", tool);
      if (view !== undefined) params.set("view", view);
      const query = params.toString();
      return query.length > 0 ? `/explore?${query}` : "/explore";
    }
  }
}

/** Primary navigation entries. Kept in this module so tests can assert the hierarchy. */
export const PRIMARY_NAV_ENTRIES: readonly { id: EnvironmentId; label: string; href: string }[] = [
  { id: "simulation", label: "Simulation", href: "/simulation" },
  { id: "engineering", label: "Engineering", href: "/engineering" },
  { id: "intelligence", label: "Intelligence", href: "/intelligence" },
  { id: "explore", label: "Explore", href: "/explore" },
] as const;

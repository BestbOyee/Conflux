/**
 * UI-safe re-exports and helpers for environment components. Keeps React
 * components importing a client-safe module while the base model stays pure.
 */

export {
  ENGINEERING_TOOLS,
  INTELLIGENCE_SECTIONS,
  EXPLORE_SECTIONS,
  ACADEMY_VIEWS,
  parseEngineeringTool,
  parseIntelligenceSection,
  parseExploreSection,
  parseAcademyView,
  environmentHref,
  type EngineeringToolId,
  type IntelligenceSectionId,
  type ExploreSectionId,
  type AcademyViewId,
} from "./environments";

/** Update one query parameter without a Next.js navigation or state reset. */
export function replaceQueryParamSafe(key: string, value: string | null): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (value === null || value.length === 0) {
    url.searchParams.delete(key);
  } else {
    url.searchParams.set(key, value);
  }
  const next = `${url.pathname}${url.search}`;
  if (next !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(window.history.state, "", next);
  }
}

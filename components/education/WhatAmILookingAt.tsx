"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Eye, HelpCircle, Search, X } from "lucide-react";
import {
  formatLatitudeDeg,
  formatLongitudeDeg,
  formatMegabitsPerSecond,
  formatPercent,
} from "@/lib/format/geo";
import {
  EXPLANATIONS,
  getExplanation,
  getInterfaceExplanation,
  searchExplanations,
} from "@/lib/tutorial/explanationRegistry";
import { EARTH_MEAN_RADIUS_METERS } from "@/lib/simulation/shared/constants";
import { cn } from "@/lib/utils/cn";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { openExplanationForUser } from "./ExplanationButton";
import type { InterfaceExplanation } from "@/types/tutorial";

const RAD_TO_DEG = 180 / Math.PI;

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
        {label}
      </div>
      <p className="mt-0.5 text-[10px] leading-relaxed text-ink-muted">{value}</p>
    </div>
  );
}

function InterfaceFields({ entry }: { entry: InterfaceExplanation }) {
  return (
    <div className="space-y-2.5">
      <Field label="What it is" value={entry.whatItIs} />
      <Field label="What it does" value={entry.whatItDoes} />
      <Field label="Why it matters" value={entry.whyItMatters} />
      <Field label="How it affects the simulation" value={entry.simulationEffect} />
      <div>
        <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
          Technical terminology
        </div>
        <div className="mt-1 flex flex-wrap gap-1">
          {entry.terminology.map((term) => (
            <span key={term} className="cf-badge normal-case tracking-normal">
              {term}
            </span>
          ))}
        </div>
      </div>
      {entry.conceptIds.length > 0 ? (
        <div>
          <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
            Related concepts
          </div>
          <div className="mt-1 flex flex-wrap gap-1">
            {entry.conceptIds.map((conceptId) => {
              const concept = getExplanation(conceptId);
              if (concept === null) return null;
              return (
                <button
                  key={conceptId}
                  type="button"
                  onClick={() => openExplanationForUser(conceptId)}
                  className="cursor-pointer rounded border border-line px-1.5 py-0.5 text-[9px] text-accent-strong transition-colors hover:border-accent/40 hover:bg-accent/[0.06]"
                >
                  {concept.term}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function defaultViewExplanationId(pathname: string, workspaceMode: string): string {
  if (pathname.startsWith("/experiments")) return "experiments-catalog";
  if (pathname.startsWith("/academy")) return "academy-catalog";
  if (pathname.startsWith("/analytics")) return "analytics-workspace";
  if (pathname.startsWith("/explore")) {
    if (workspaceMode === "experiments") return "experiments-catalog";
    if (workspaceMode === "sustainability") return "long-term-orbital-sustainability";
    return "orbital-object-classification";
  }
  if (pathname.startsWith("/engineering") || pathname.startsWith("/design") || pathname.startsWith("/operations")) {
    return workspaceMode === "optimization" ? "analytics-workspace" : "design-workspace";
  }
  if (pathname.startsWith("/intelligence")) {
    return workspaceMode === "autonomy" ? "autonomy-levels" : "intelligence-workspace";
  }
  if (pathname.startsWith("/autonomy")) return "autonomy-levels";
  if (pathname.startsWith("/real-world")) return "orbital-object-classification";
  if (pathname.startsWith("/sustainability")) return "long-term-orbital-sustainability";
  if (pathname.startsWith("/simulation")) {
    if (workspaceMode === "infrastructure") return "context-tab-manage";
    return "viewport";
  }
  return "viewport";
}

function WhatAmILookingAtPanel() {
  const pathname = usePathname();
  const setOpen = useInterfaceStore((state) => state.setWhatAmILookingAtOpen);
  const workspaceMode = useInterfaceStore((state) => state.workspaceMode);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const links = useSimulationStore((state) => state.simulationState.links);

  const [inspectMode, setInspectMode] = useState(false);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!inspectMode) return;
    document.body.dataset.helpInspect = "true";
    const readTarget = (target: EventTarget | null): void => {
      if (!(target instanceof Element)) return;
      const annotated = target.closest("[data-explain-id]");
      if (!(annotated instanceof HTMLElement)) return;
      const id = annotated.dataset.explainId;
      if (id !== undefined && getInterfaceExplanation(id) !== null) {
        setInspectedId(id);
      }
    };
    const handlePointerOver = (event: Event): void => readTarget(event.target);
    const handleClick = (event: Event): void => readTarget(event.target);
    document.addEventListener("pointerover", handlePointerOver, true);
    document.addEventListener("click", handleClick, true);
    return () => {
      delete document.body.dataset.helpInspect;
      document.removeEventListener("pointerover", handlePointerOver, true);
      document.removeEventListener("click", handleClick, true);
    };
  }, [inspectMode]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      if (inspectMode) {
        setInspectMode(false);
      } else {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [inspectMode, setOpen]);

  const results = useMemo(() => searchExplanations(query), [query]);
  const defaultId = defaultViewExplanationId(pathname, workspaceMode);
  const defaultEntry = getInterfaceExplanation(defaultId);
  const inspectedEntry = getInterfaceExplanation(inspectedId);
  const inspecting = query.trim().length > 0;

  const selectedTemplateId =
    selectedEntity === null
      ? null
      : selectedEntity.kind === "satellite"
        ? "entity-satellite"
        : selectedEntity.kind === "ground-station"
          ? "entity-ground-station"
          : "entity-link";
  const selectedEntry = getInterfaceExplanation(selectedTemplateId);

  const selectedLive = (() => {
    if (selectedEntity === null) return null;
    if (selectedEntity.kind === "satellite") {
      const satellite = satellites.find((entry) => entry.id === selectedEntity.id);
      if (satellite === undefined) return "This satellite is not present in the current simulation state.";
      const altitudeKm = (satellite.orbit.semiMajorAxisMeters - EARTH_MEAN_RADIUS_METERS) / 1000;
      const incidentActive = links.filter(
        (link) =>
          link.status === "active" &&
          ((link.source.kind === "satellite" && link.source.id === satellite.id) ||
            (link.destination.kind === "satellite" && link.destination.id === satellite.id)),
      ).length;
      return `${satellite.name} (${satellite.id}) · ${satellite.status} · altitude ${altitudeKm.toFixed(0)} km · inclination ${(
        satellite.orbit.inclinationRad * RAD_TO_DEG
      ).toFixed(1)}° · ${incidentActive} active incident link(s).`;
    }
    if (selectedEntity.kind === "ground-station") {
      const station = groundStations.find((entry) => entry.id === selectedEntity.id);
      if (station === undefined) return "This ground station is not present in the current simulation state.";
      const incidentActive = links.filter(
        (link) =>
          link.status === "active" &&
          ((link.source.kind === "ground-station" && link.source.id === station.id) ||
            (link.destination.kind === "ground-station" && link.destination.id === station.id)),
      ).length;
      return `${station.name} (${station.id}) · ${station.status} · ${formatLatitudeDeg(
        station.latitudeRad,
      )}, ${formatLongitudeDeg(station.longitudeRad)} · ${incidentActive} active incident link(s).`;
    }
    const link = links.find((entry) => entry.id === selectedEntity.id);
    if (link === undefined) {
      return `Link ${selectedEntity.id} is not geometrically available at this simulated time.`;
    }
    const label = (kind: string, id: string): string => {
      if (kind === "satellite") {
        return satellites.find((entry) => entry.id === id)?.name ?? id;
      }
      return groundStations.find((entry) => entry.id === id)?.name ?? id;
    };
    return `${label(link.source.kind, link.source.id)} ↔ ${label(
      link.destination.kind,
      link.destination.id,
    )} · ${link.type === "satellite-ground" ? "satellite-ground" : "inter-satellite"} · ${
      link.status
    } · ${formatMegabitsPerSecond(link.capacityMbps)} · ${formatPercent(link.utilization)} used.`;
  })();

  return (
    <aside
      aria-label="What am I looking at?"
      className="cf-scroll-region fixed bottom-3 left-3 right-3 top-16 z-[60] flex flex-col overflow-y-auto rounded-lg border border-line-strong bg-abyss/97 shadow-2xl shadow-black/50 backdrop-blur sm:left-auto sm:w-[23rem]"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-abyss/95 px-3.5 py-3 backdrop-blur">
        <div className="flex items-center gap-2">
          <HelpCircle aria-hidden="true" className="h-4 w-4 text-accent" />
          <div>
            <h2 className="text-[12px] font-semibold text-ink">What am I looking at?</h2>
            <p className="text-[9px] text-ink-faint">Concepts, controls, and selected objects</p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close what am I looking at"
          onClick={() => setOpen(false)}
          className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/5 hover:text-ink"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-3 p-3.5">
        <button
          type="button"
          aria-pressed={inspectMode}
          onClick={() => setInspectMode((value) => !value)}
          className={cn(
            "flex w-full cursor-pointer items-center gap-2 rounded-md border px-2.5 py-2 text-left text-[10px] transition-colors",
            inspectMode
              ? "border-accent/50 bg-accent/10 text-accent-strong"
              : "border-line bg-panel/40 text-ink-muted hover:border-line-strong hover:text-ink",
          )}
        >
          <Eye aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{inspectMode ? "Inspecting elements" : "Inspect interface elements"}</span>
            <span className="mt-0.5 block text-[9px] leading-snug text-ink-faint">
              {inspectMode
                ? "Point at or tap any highlighted control. Clicking still works normally. Press Escape to stop."
                : "Turn on, then point at or tap any highlighted control."}
            </span>
          </span>
        </button>

        {selectedEntry !== null ? (
          <section className="rounded-md border border-accent/25 bg-accent/[0.04] p-2.5" aria-label="Selected object explanation">
            <div className="flex items-center justify-between gap-2">
              <h3 className="cf-section-label">Selected {selectedEntry.label.toLowerCase()}</h3>
              <span className="cf-badge cf-badge-selected">Live selection</span>
            </div>
            {selectedLive !== null ? (
              <p className="mt-1.5 rounded border border-line/70 bg-void/40 px-2 py-1.5 font-mono text-[9px] leading-relaxed text-ink">
                {selectedLive}
              </p>
            ) : null}
            <div className="mt-2.5">
              <InterfaceFields entry={selectedEntry} />
            </div>
          </section>
        ) : null}

        {inspectedEntry !== null ? (
          <section className="rounded-md border border-line bg-panel/50 p-2.5" aria-label="Inspected interface element explanation">
            <div className="flex items-center justify-between gap-2">
              <h3 className="cf-section-label">{inspectedEntry.label}</h3>
              <span className="cf-badge">Inspected element</span>
            </div>
            <div className="mt-2.5">
              <InterfaceFields entry={inspectedEntry} />
            </div>
          </section>
        ) : null}

        {selectedEntry === null && inspectedEntry === null && defaultEntry !== null ? (
          <section className="rounded-md border border-line bg-panel/50 p-2.5" aria-label="Current view explanation">
            <div className="flex items-center justify-between gap-2">
              <h3 className="cf-section-label">{defaultEntry.label}</h3>
              <span className="cf-badge">Current view</span>
            </div>
            <div className="mt-2.5">
              <InterfaceFields entry={defaultEntry} />
            </div>
          </section>
        ) : null}

        <section aria-label="Search explanations">
          <label className="relative block">
            <span className="sr-only">Search concepts and interface elements</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-faint"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search concepts and elements"
              className="cf-input w-full pl-8"
            />
          </label>

          {inspecting ? (
            <div className="mt-2 space-y-3">
              {results.concepts.length === 0 && results.interfaceElements.length === 0 ? (
                <p className="text-[10px] text-ink-faint">No matching explanation.</p>
              ) : null}
              {results.concepts.length > 0 ? (
                <div>
                  <div className="cf-section-label">Concepts</div>
                  <ul className="mt-1.5 space-y-1">
                    {results.concepts.map((entry) => (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => openExplanationForUser(entry.id)}
                          className="w-full cursor-pointer rounded border border-line/70 bg-panel/35 px-2 py-1.5 text-left text-[10px] text-ink-muted transition-colors hover:border-accent/35 hover:text-ink"
                        >
                          <span className="block font-medium text-ink">{entry.term}</span>
                          <span className="mt-0.5 block text-[9px] leading-snug text-ink-faint">
                            {entry.definition}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {results.interfaceElements.length > 0 ? (
                <div>
                  <div className="cf-section-label">Interface elements</div>
                  <ul className="mt-1.5 space-y-1">
                    {results.interfaceElements.map((entry) => (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setInspectedId(entry.id);
                            setQuery("");
                          }}
                          className="w-full cursor-pointer rounded border border-line/70 bg-panel/35 px-2 py-1.5 text-left text-[10px] text-ink-muted transition-colors hover:border-accent/35 hover:text-ink"
                        >
                          <span className="block font-medium text-ink">{entry.label}</span>
                          <span className="mt-0.5 block text-[9px] leading-snug text-ink-faint">
                            {entry.whatItIs}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="mt-3">
              <div className="cf-section-label">Concept library · {EXPLANATIONS.length}</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {EXPLANATIONS.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => openExplanationForUser(entry.id)}
                    className="cursor-pointer rounded border border-line/70 px-1.5 py-0.5 text-[9px] text-ink-muted transition-colors hover:border-accent/40 hover:text-accent-strong"
                  >
                    {entry.term}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <p className="text-[9px] leading-relaxed text-ink-faint">
          Explanations live in one registry and describe the real models in CONFLUX. They do
          not replace the live simulation values.
        </p>
      </div>
    </aside>
  );
}

/** Persistent contextual help control. Opens a non-blocking explanation panel. */
export function WhatAmILookingAt() {
  const open = useInterfaceStore((state) => state.whatAmILookingAtOpen);
  if (!open) return null;
  return <WhatAmILookingAtPanel />;
}

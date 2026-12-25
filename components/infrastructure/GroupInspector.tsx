"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Layers, RadioTower } from "lucide-react";
import { Collapsible } from "@/components/ui/Collapsible";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { environmentHref } from "@/lib/navigation/environments";
import { getCircularOrbitPlaneKey } from "@/lib/simulation/space/orbitalMechanics";
import { useAutonomyStore } from "@/store/autonomyStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import type { Satellite } from "@/types/space";

export interface OrbitalPlaneGroup {
  key: string;
  label: string;
  satellites: Satellite[];
  inclinationDeg: number;
  raanDeg: number;
  semiMajorAxisKm: number;
}

/** Build circular-orbit plane groups from the live satellite definitions. */
export function useOrbitalPlaneGroups(): OrbitalPlaneGroup[] {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  return useMemo(() => {
    const groups = new Map<string, Satellite[]>();
    for (const satellite of satellites) {
      if (satellite.orbit.eccentricity !== 0) continue;
      try {
        const key = getCircularOrbitPlaneKey(satellite.orbit);
        const list = groups.get(key);
        if (list === undefined) groups.set(key, [satellite]);
        else list.push(satellite);
      } catch {
        // Unsupported orbits are rejected by the engine; ignore them for display.
      }
    }
    return [...groups.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, members], index) => {
        const sample = members[0]!.orbit;
        return {
          key,
          label: `Orbital plane ${index + 1}`,
          satellites: members,
          inclinationDeg: (sample.inclinationRad * 180) / Math.PI,
          raanDeg: (((sample.raanRad * 180) / Math.PI) % 360 + 360) % 360,
          semiMajorAxisKm: sample.semiMajorAxisMeters / 1000,
        };
      });
  }, [satellites]);
}

function DataRow({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{term}</dt>
      <dd className="text-right font-mono text-[10px] text-ink-muted">{value}</dd>
    </div>
  );
}

/**
 * Contextual inspector for an orbital-plane infrastructure group. Groups are
 * derived from the live circular orbits, not stored separately.
 */
export function GroupInspector({ group }: { group: OrbitalPlaneGroup }) {
  const selectedGroupKey = useInterfaceStore((state) => state.selectedGroupKey);
  const selectGroup = useInterfaceStore((state) => state.selectGroup);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const setInspectorTab = useInterfaceStore((state) => state.setInspectorTab);
  const snapshot = useAutonomyStore((state) => state.snapshot);

  const online = group.satellites.filter((satellite) => satellite.status === "operational").length;
  const offline = group.satellites.filter((satellite) => satellite.status === "offline").length;
  const satelliteIds = new Set(group.satellites.map((satellite) => satellite.id));
  const assignedAgents =
    snapshot?.agents.filter(
      (agent) => agent.assignment.kind === "satellite" && agent.assignment.id !== null && satelliteIds.has(agent.assignment.id),
    ) ?? [];

  const focusSatellite = (id: string): void => {
    selectGroup(null);
    selectEntity({ kind: "satellite", id });
  };

  return (
    <div className="mt-3 space-y-3" data-tutorial-id="group-inspector">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Layers aria-hidden="true" className="h-3.5 w-3.5 text-accent" />
            <h4 className="truncate text-[12px] font-semibold text-ink">{group.label}</h4>
          </div>
          <p className="mt-0.5 text-[9px] text-ink-faint">
            {group.satellites.length} satellites · shared circular orbital plane
          </p>
        </div>
        <button
          type="button"
          onClick={() => selectGroup(null)}
          className="shrink-0 cursor-pointer text-[10px] text-accent transition-colors hover:text-accent-strong"
          aria-pressed={selectedGroupKey === group.key}
        >
          Clear
        </button>
      </div>

      <section aria-label="Group overview">
        <h5 className="text-[9px] font-semibold uppercase tracking-[0.1em] text-ink-faint">Overview</h5>
        <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[9px]">
          <div className="rounded border border-line bg-void/30 px-2 py-1.5">
            <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Satellites</div>
            <div className="mt-0.5 font-mono text-[11px] text-ink">{group.satellites.length}</div>
          </div>
          <div className="rounded border border-line bg-void/30 px-2 py-1.5">
            <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">Status</div>
            <div className="mt-0.5 font-mono text-[11px] text-ink">
              {online} online<span className="text-ink-faint"> · {offline} offline</span>
            </div>
          </div>
        </div>
      </section>

      <Collapsible
        title="Technical details"
        description="Plane geometry derived from live orbits"
        className="border-t border-line/70 pt-2"
      >
        <dl className="mt-2 space-y-1.5 text-[10px]">
          <DataRow term="Semi-major axis" value={`${group.semiMajorAxisKm.toFixed(1)} km`} />
          <DataRow term="Inclination" value={`${group.inclinationDeg.toFixed(2)}°`} />
          <DataRow term="RAAN" value={`${group.raanDeg.toFixed(2)}°`} />
          <DataRow term="Geometry" value="Circular · shared plane key" />
        </dl>
      </Collapsible>

      <Collapsible
        title="Relationships"
        description="Member satellites and assigned agents"
        className="border-t border-line/70 pt-2"
      >
        <div className="mt-2 space-y-2">
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
              Member satellites
            </div>
            <ul className="mt-1 space-y-1">
              {group.satellites.map((satellite) => (
                <li key={satellite.id}>
                  <button
                    type="button"
                    onClick={() => focusSatellite(satellite.id)}
                    className="flex w-full items-center justify-between gap-2 rounded border border-line/70 bg-panel/30 px-2 py-1.5 text-left transition-colors hover:border-line-strong hover:bg-white/[0.03]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-[10px] text-ink">{satellite.name}</span>
                      <span className="block font-mono text-[8px] text-ink-faint">{satellite.id}</span>
                    </span>
                    <StatusBadge status={satellite.status} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
              Assigned agents
            </div>
            {assignedAgents.length === 0 ? (
              <p className="mt-1 text-[9px] text-ink-faint">
                No active agents are assigned to this group&apos;s satellites.
              </p>
            ) : (
              <ul className="mt-1 space-y-0.5 text-[9px] text-ink-muted">
                {assignedAgents.map((agent) => (
                  <li key={agent.id}>
                    {agent.name} · {agent.assignment.id}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Collapsible>

      <div className="flex flex-wrap gap-1.5 border-t border-line/70 pt-2.5">
        <button
          type="button"
          onClick={() => {
            const first = group.satellites[0];
            if (first !== undefined) focusSatellite(first.id);
          }}
          className="cf-btn cf-btn-primary h-7 text-[10px]"
        >
          <RadioTower aria-hidden="true" className="h-3 w-3" />
          Inspect first satellite
        </button>
        <button
          type="button"
          onClick={() => setInspectorTab("network")}
          className="cf-btn h-7 text-[10px]"
        >
          Network inspector
        </button>
        <Link
          href={environmentHref("intelligence", "analysis")}
          className="cf-btn h-7 text-[10px]"
        >
          Open System Analysis
        </Link>
      </div>
    </div>
  );
}

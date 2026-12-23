"use client";

import { useMemo } from "react";
import { Info, Network, Satellite } from "lucide-react";
import { orbitDisplayValues } from "@/lib/simulation/design/designConfig";
import {
  getCircularOrbitPlaneKey,
} from "@/lib/simulation/space/orbitalMechanics";
import { useFeedbackStore } from "@/store/feedbackStore";
import type { EngineeringDesign } from "@/types/design";
import type { DesignSceneSelection } from "./DesignScene";
import { OrbitEditor } from "./OrbitEditor";
import { Badge, NumberField, SectionCard, formatNumber } from "./ui";
import { useApplyEdit } from "./useDesignEditing";

interface OrbitalNetworkStageProps {
  design: EngineeringDesign;
  selected: DesignSceneSelection | null;
  onSelect: (selection: DesignSceneSelection | null) => void;
}

export function OrbitalNetworkStage({ design, selected, onSelect }: OrbitalNetworkStageProps) {
  const applyEdit = useApplyEdit();
  const notify = useFeedbackStore((state) => state.notify);
  const satellite =
    selected?.kind === "satellite"
      ? design.satellites.find((entry) => entry.id === selected.id) ?? null
      : design.satellites[0] ?? null;

  const planeGroups = useMemo(() => {
    const groups = new Map<string, { count: number; altitudeKm: number; inclinationDeg: number; raanDeg: number; ids: string[] }>();
    for (const entry of design.satellites) {
      try {
        const key = getCircularOrbitPlaneKey(entry.orbit);
        const existing = groups.get(key);
        if (existing !== undefined) {
          existing.count += 1;
          existing.ids.push(entry.id);
        } else {
          const display = orbitDisplayValues(entry.orbit);
        groups.set(key, {
            count: 1,
            altitudeKm: display.altitudeKm,
            inclinationDeg: display.inclinationDeg,
            raanDeg: display.raanDeg,
            ids: [entry.id],
          });
        }
      } catch {
        // Invalid orbit is reported by validation elsewhere.
      }
    }
    return [...groups.entries()].map(([key, value]) => ({ key, ...value }));
  }, [design.satellites]);

  return (
    <div className="space-y-3">
      <SectionCard
        title="Orbital configuration"
        description="Choose a satellite, then edit its circular orbit directly or start from a preset. The preview and evaluation propagate the same orbital elements with the two-body model."
        explainId="design-orbit-stage"
      >
        {design.satellites.length === 0 ? (
          <div className="rounded-md border border-dashed border-line px-3 py-5 text-center text-[11px] text-ink-muted">
            Add a satellite in Stage 2 (Build Infrastructure) before configuring its orbit.
          </div>
        ) : (
          <>
            <div className="cf-scroll-region flex max-h-28 flex-wrap gap-1 overflow-y-auto pb-1">
              {design.satellites.map((entry) => {
                const active = satellite?.id === entry.id;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onSelect({ kind: "satellite", id: entry.id })}
                    className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[10px] transition-colors ${
                      active
                        ? "border-accent/50 bg-accent/[0.1] text-accent-strong"
                        : "border-line/70 text-ink-muted hover:border-line-strong hover:text-ink"
                    }`}
                  >
                    <Satellite aria-hidden="true" className="h-3 w-3" />
                    {entry.name}
                  </button>
                );
              })}
            </div>
            {satellite !== null ? (
              <div className="mt-2">
                <OrbitEditor key={satellite.id} satellite={satellite} />
              </div>
            ) : (
              <p className="mt-2 text-[10px] text-ink-faint">Select a satellite to edit its orbit.</p>
            )}
          </>
        )}
      </SectionCard>

      <SectionCard
        title="Orbital plane distribution"
        description="Satellites sharing the same semi-major axis, inclination, and RAAN share one orbital track. Different RAAN or inclination values create distinct planes."
        explainId="design-plane-distribution"
      >
        {planeGroups.length === 0 ? (
          <p className="text-[10px] text-ink-faint">No orbital planes to summarize yet.</p>
        ) : (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {planeGroups.map((group, index) => (
              <div key={group.key} className="flex items-center justify-between gap-2 rounded-md border border-line/70 bg-panel-inset px-2.5 py-1.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[10px] font-medium text-ink">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: ["#38bdf8", "#34d399", "#f59e0b", "#c084fc", "#f472b6", "#22d3ee"][index % 6] }}
                    />
                    Plane {index + 1}
                    <span className="font-normal text-ink-faint">
                      {formatNumber(group.altitudeKm, 0)} km · {formatNumber(group.inclinationDeg, 1)}° · RAAN {formatNumber(group.raanDeg, 1)}°
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-[9px] text-ink-faint">
                    {group.count} satellite{group.count === 1 ? "" : "s"} · {group.ids.join(", ")}
                  </div>
                </div>
                <Badge tone={group.count > 1 ? "good" : "neutral"}>{group.count} sat</Badge>
              </div>
            ))}
          </div>
        )}
        <details className="mt-2 text-[10px] text-ink-muted">
          <summary className="cursor-pointer select-none text-[10px] font-medium text-accent-strong">
            How plane selection and distribution affect coverage
          </summary>
          <ul className="mt-1.5 list-inside list-disc space-y-0.5 leading-relaxed">
            <li><strong className="text-ink">Inclination</strong> sets the latitude band: a 53° orbit never passes over the poles, while a near-polar orbit does.</li>
            <li><strong className="text-ink">RAAN</strong> rotates the plane around Earth&apos;s axis. Spreading RAAN values separates planes so all satellites do not cross the same region together.</li>
            <li><strong className="text-ink">Initial orbital anomaly</strong> spaces satellites within a plane; equal spacing gives more even revisit over time.</li>
            <li><strong className="text-ink">Altitude</strong> changes period and field of view, and therefore latency, coverage footprint, and link time.</li>
          </ul>
        </details>
      </SectionCard>

      <SectionCard
        title="Network parameters"
        description="Network-level switches applied to every isolated evaluation and to the 3D preview. They never modify the active simulation."
        explainId="design-network-parameters"
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex cursor-pointer items-start gap-2 rounded-md border border-line/70 bg-panel-inset px-2.5 py-2">
            <input
              type="checkbox"
              checked={design.interSatelliteLinksEnabled}
              onChange={(event) => {
                const error = applyEdit((current) => ({
                  ...current,
                  interSatelliteLinksEnabled: event.target.checked,
                }));
                if (error !== null) notify({ kind: "error", message: "Could not update network setting.", detail: error });
              }}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-sky-400"
            />
            <span className="min-w-0">
              <span className="block text-[11px] font-medium text-ink">Inter-satellite links</span>
              <span className="mt-0.5 block text-[9px] leading-snug text-ink-faint">
                Allow modeled satellite-to-satellite links when line of sight, range, and capacity rules pass. Without them, satellites communicate only through ground stations.
              </span>
            </span>
          </label>
          <NumberField
            label="Network update interval"
            unit="seconds"
            value={design.networkUpdateIntervalSeconds}
            min={1}
            max={3600}
            step={1}
            help="How often the simulation engine refreshes visibility and links while propagating. Shorter intervals cost more compute but resolve faster changes."
            onCommit={(value) => {
              if (!Number.isFinite(value) || value < 1 || value > 3600) {
                return "Network update interval must be between 1 and 3600 seconds.";
              }
              return applyEdit((current) => ({ ...current, networkUpdateIntervalSeconds: value }));
            }}
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-line/60 bg-panel-inset px-2.5 py-2 text-[9px] leading-relaxed text-ink-faint">
          <span className="inline-flex items-center gap-1 text-ink-muted">
            <Network aria-hidden="true" className="h-3 w-3 text-accent" />
            Design epoch: <span className="font-mono text-[10px] text-ink">{new Date(design.epochUnixSeconds * 1000).toISOString()}</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <Info aria-hidden="true" className="h-3 w-3" />
            Demand entries: {Object.keys(design.demandByNodeKey).length}. Node demand defaults come from the scenario; link allocation uses the existing capacity model.
          </span>
        </div>
      </SectionCard>
    </div>
  );
}

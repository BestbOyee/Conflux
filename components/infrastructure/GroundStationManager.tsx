"use client";

import { useState } from "react";
import { Plus, RadioTower } from "lucide-react";
import { GROUND_STATION_COLOR } from "@/components/space/networkVisuals";
import { createConfiguredGroundStation, createGroundStationId } from "@/lib/simulation/space/groundStations";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { cn } from "@/lib/utils/cn";
import { GroundStationForm } from "./GroundStationForm";

/**
 * Ground-station management list and add form. Integrates into the main
 * infrastructure sidebar rather than a separate workspace. All edits go through
 * simulated ground-station events and immediately rebuild the network.
 */
export function GroundStationManager() {
  const groundStations = useSimulationStore((state) => state.simulationState.groundStations);
  const addGroundStation = useSimulationStore((state) => state.addGroundStation);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);

  const [isAdding, setIsAdding] = useState(false);

  const onlineCount = groundStations.filter((station) => station.status !== "offline").length;

  return (
    <section className="border-b border-line px-4 py-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-faint">
          Ground stations
        </h3>
        <span className="font-mono text-[10px] tabular-nums text-ink-faint">
          {onlineCount}/{groundStations.length} online
        </span>
      </div>

      {groundStations.length === 0 ? (
        <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
          No ground stations in this scenario. Add one to start creating satellite-to-ground
          links.
        </p>
      ) : (
        <ul className="mt-2 space-y-1" aria-label="Ground stations">
          {groundStations.map((station) => {
            const isSelected =
              selectedEntity?.kind === "ground-station" && selectedEntity.id === station.id;
            const offline = station.status === "offline";
            return (
              <li key={station.id}>
                <button
                  type="button"
                  onClick={() => selectEntity({ kind: "ground-station", id: station.id })}
                  aria-pressed={isSelected}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-2 rounded border px-2 py-1.5 text-left transition-colors",
                    isSelected
                      ? "border-accent/35 bg-accent/10"
                      : "border-transparent hover:border-line hover:bg-white/[0.03]",
                  )}
                >
                  <RadioTower
                    aria-hidden="true"
                    className={cn("h-3 w-3 shrink-0", offline && "text-ink-faint")}
                    style={offline ? undefined : { color: GROUND_STATION_COLOR }}
                    strokeWidth={1.75}
                  />
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        "block truncate font-mono text-[10px]",
                        isSelected ? "text-ink" : "text-ink-muted",
                        offline && "line-through decoration-ink-faint/60",
                      )}
                    >
                      {station.name}
                    </span>
                    <span className="block truncate text-[9px] text-ink-faint">
                      {station.region ?? "Unassigned"} · {station.activeLinkIds.length} active{" "}
                      {station.activeLinkIds.length === 1 ? "link" : "links"}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "h-1.5 w-1.5 shrink-0 rounded-full",
                      offline ? "bg-ink-faint" : station.status === "degraded" ? "bg-warn" : "bg-signal",
                    )}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-3">
        {isAdding ? (
          <div className="rounded-md border border-line/70 bg-panel/30 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint">
                Add ground station
              </h4>
              <button
                type="button"
                onClick={() => setIsAdding(false)}
                className="cursor-pointer text-[10px] text-ink-faint transition-colors hover:text-ink"
              >
                Close
              </button>
            </div>
            <GroundStationForm
              submitLabel="Add station"
              onCancel={() => setIsAdding(false)}
              onSubmit={(configuration) => {
                const id = createGroundStationId(groundStations.map((station) => station.id));
                let station;
                try {
                  station = createConfiguredGroundStation(id, configuration);
                } catch (error) {
                  return error instanceof Error ? error.message : "Invalid ground station.";
                }
                const outcome = addGroundStation(station);
                if (!outcome.accepted) {
                  return outcome.reason;
                }
                selectEntity({ kind: "ground-station", id });
                setIsAdding(false);
                return null;
              }}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="inline-flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-accent/35 bg-accent/10 text-[11px] font-medium text-accent-strong transition-colors hover:bg-accent/15"
          >
            <Plus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
            Add ground station
          </button>
        )}
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
        Click a station in the scene or list to inspect and edit it. Adding, editing, disabling, or
        removing a station changes the live communication graph.
      </p>
    </section>
  );
}

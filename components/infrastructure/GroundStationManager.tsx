"use client";

import { useMemo, useState } from "react";
import { Plus, RadioTower } from "lucide-react";
import { GROUND_STATION_COLOR } from "@/components/space/networkVisuals";
import { createConfiguredGroundStation, createGroundStationId } from "@/lib/simulation/space/groundStations";
import type { OperationalStatus } from "@/types/space";
import { cn } from "@/lib/utils/cn";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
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
  const notify = useFeedbackStore((state) => state.notify);

  const [isAdding, setIsAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | OperationalStatus>("all");

  const onlineCount = groundStations.filter((station) => station.status !== "offline").length;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return groundStations.filter((station) => {
      if (statusFilter !== "all" && station.status !== statusFilter) return false;
      if (query.length === 0) return true;
      return (
        station.name.toLowerCase().includes(query) ||
        station.id.toLowerCase().includes(query) ||
        (station.region ?? "").toLowerCase().includes(query) ||
        (station.country ?? "").toLowerCase().includes(query)
      );
    });
  }, [groundStations, search, statusFilter]);

  return (
    <section
      className="border-b border-line px-4 py-4"
      aria-label="Ground station management"
      data-tutorial-id="ground-station-manager"
      data-explain-id="ground-station-manager"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="cf-section-label">Ground stations</h3>
        <span className="font-mono text-[10px] tabular-nums text-ink-faint">
          {onlineCount}/{groundStations.length} online
        </span>
      </div>

      <div className="mt-2 space-y-1.5">
        <label className="block">
          <span className="sr-only">Search ground stations</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, id, region, or country"
            className="cf-input w-full font-sans"
          />
        </label>
        <div className="flex items-center justify-between gap-2">
          <label className="flex flex-1 items-center gap-1.5 text-[9px] uppercase tracking-[0.1em] text-ink-faint">
            Status
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as "all" | OperationalStatus)}
              className="cf-input flex-1 cursor-pointer font-sans normal-case tracking-normal"
            >
              <option value="all">All statuses</option>
              <option value="operational">Operational</option>
              <option value="degraded">Degraded</option>
              <option value="offline">Offline</option>
            </select>
          </label>
          <span className="shrink-0 text-[9px] text-ink-faint">
            {filtered.length}/{groundStations.length}
          </span>
        </div>
      </div>

      {groundStations.length === 0 ? (
        <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
          No ground stations in this scenario. Add one to start creating satellite-to-ground
          links.
        </p>
      ) : filtered.length === 0 ? (
        <p className="mt-2 text-[11px] leading-relaxed text-ink-faint">
          No ground stations match the current search and status filter.
        </p>
      ) : (
        <ul className="mt-2 space-y-1" aria-label="Ground stations">
          {filtered.map((station) => {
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
                      )}
                    >
                      {station.name}
                    </span>
                    <span className="block truncate text-[9px] text-ink-faint">
                      {station.region ?? "Unassigned"} · {station.activeLinkIds.length} active{" "}
                      {station.activeLinkIds.length === 1 ? "link" : "links"}
                    </span>
                  </span>
                  <StatusBadge status={station.status} />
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
                notify({
                  kind: "success",
                  message: `${station.name} added.`,
                  detail: `Assigned id ${id}; network links recalculated.`,
                });
                return null;
              }}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="cf-btn cf-btn-primary h-8 w-full font-medium"
          >
            <Plus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
            Add ground station
          </button>
        )}
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-ink-faint">
        Click a station in the scene or list to inspect, edit, disable, or remove it from the
        Selected object tab. Changes update the live communication graph.
      </p>
    </section>
  );
}

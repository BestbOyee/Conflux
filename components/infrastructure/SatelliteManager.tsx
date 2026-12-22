"use client";

import { useMemo, useState } from "react";
import { Pencil, Plus, Power, PowerOff, Satellite as SatelliteIcon, Trash2 } from "lucide-react";
import { SATELLITE_CATEGORY_COLORS, SATELLITE_CATEGORY_LABELS } from "@/components/space/satelliteVisuals";
import { createConfiguredSatellite, createSatelliteId, type SatelliteChanges } from "@/lib/simulation/space/satellites";
import type { Satellite, SatelliteCategory, OperationalStatus } from "@/types/space";
import { cn } from "@/lib/utils/cn";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useFeedbackStore } from "@/store/feedbackStore";
import { useInterfaceStore } from "@/store/interfaceStore";
import { useSimulationStore } from "@/store/simulationStore";
import { SatelliteForm } from "./SatelliteForm";

function orbitSignature(satellite: Satellite): string {
  return JSON.stringify(satellite.orbit);
}

function changesFromSatellite(target: Satellite, next: ReturnType<typeof createConfiguredSatellite>): SatelliteChanges {
  const changes: SatelliteChanges = {};
  if (next.name !== target.name) changes.name = next.name;
  if (next.category !== target.category) changes.category = next.category;
  if (next.communicationRangeMeters !== target.communicationRangeMeters) {
    changes.communicationRangeMeters = next.communicationRangeMeters;
  }
  if (next.communicationCapacityMbps !== target.communicationCapacityMbps) {
    changes.communicationCapacityMbps = next.communicationCapacityMbps;
  }
  if (next.powerCapacityWh !== target.powerCapacityWh) changes.powerCapacityWh = next.powerCapacityWh;
  if (next.powerConsumptionRateWatts !== target.powerConsumptionRateWatts) {
    changes.powerConsumptionRateWatts = next.powerConsumptionRateWatts;
  }
  if (next.powerGenerationRateWatts !== target.powerGenerationRateWatts) {
    changes.powerGenerationRateWatts = next.powerGenerationRateWatts;
  }
  if (next.operationalPowerThresholdWh !== target.operationalPowerThresholdWh) {
    changes.operationalPowerThresholdWh = next.operationalPowerThresholdWh;
  }
  return changes;
}

/**
 * Searchable satellite management list with add, edit, remove, disable, and
 * restore actions. Every change uses the same typed engine events as the
 * inspector and immediately updates the live simulation.
 */
export function SatelliteManager() {
  const satellites = useSimulationStore((state) => state.simulationState.satellites);
  const addSatellite = useSimulationStore((state) => state.addSatellite);
  const updateSatellite = useSimulationStore((state) => state.updateSatellite);
  const removeSatellite = useSimulationStore((state) => state.removeSatellite);
  const disableSatellite = useSimulationStore((state) => state.disableSatellite);
  const enableSatellite = useSimulationStore((state) => state.enableSatellite);
  const selectedEntity = useInterfaceStore((state) => state.selectedEntity);
  const selectEntity = useInterfaceStore((state) => state.selectEntity);
  const notify = useFeedbackStore((state) => state.notify);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | SatelliteCategory>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | OperationalStatus>("all");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<Satellite | null>(null);

  const onlineCount = satellites.filter((satellite) => satellite.status !== "offline").length;

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return satellites.filter((satellite) => {
      if (categoryFilter !== "all" && satellite.category !== categoryFilter) return false;
      if (statusFilter !== "all" && satellite.status !== statusFilter) return false;
      if (query.length === 0) return true;
      return (
        satellite.name.toLowerCase().includes(query) ||
        satellite.id.toLowerCase().includes(query) ||
        SATELLITE_CATEGORY_LABELS[satellite.category].toLowerCase().includes(query)
      );
    });
  }, [satellites, search, categoryFilter, statusFilter]);

  const editingSatellite =
    editingId === null ? undefined : satellites.find((satellite) => satellite.id === editingId);

  const handleToggle = (satellite: Satellite): void => {
    const offline = satellite.status === "offline";
    const outcome = offline
      ? enableSatellite(satellite.id)
      : disableSatellite(satellite.id, "Disabled by operator from infrastructure management.");
    if (!outcome.accepted) {
      notify({ kind: "error", message: "Satellite change rejected.", detail: outcome.reason });
      return;
    }
    notify({
      kind: offline ? "success" : "warning",
      message: offline
        ? `${satellite.name} restored to operational status.`
        : `${satellite.name} disabled; its links were removed.`,
    });
  };

  const handleRemove = (): void => {
    if (removeTarget === null) return;
    const target = removeTarget;
    const outcome = removeSatellite(target.id);
    setRemoveTarget(null);
    if (!outcome.accepted) {
      notify({ kind: "error", message: "Satellite was not removed.", detail: outcome.reason });
      return;
    }
    if (selectedEntity?.kind === "satellite" && selectedEntity.id === target.id) {
      selectEntity(null);
    }
    if (editingId === target.id) setEditingId(null);
    notify({ kind: "info", message: `${target.name} removed from the simulation.` });
  };

  return (
    <section
      className="border-b border-line px-4 py-4"
      aria-label="Satellite management"
      data-tutorial-id="satellite-manager"
      data-explain-id="satellite-manager"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="cf-section-label">Satellites</h3>
        <span className="font-mono text-[10px] tabular-nums text-ink-faint">
          {onlineCount}/{satellites.length} online
        </span>
      </div>

      <div className="mt-2 space-y-1.5">
        <label className="block">
          <span className="sr-only">Search satellites</span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, id, or category"
            className="cf-input w-full font-sans"
          />
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          <label className="flex flex-col gap-0.5 text-[9px] uppercase tracking-[0.1em] text-ink-faint">
            Category
            <select
              value={categoryFilter}
              onChange={(event) => setCategoryFilter(event.target.value as "all" | SatelliteCategory)}
              className="cf-input w-full cursor-pointer font-sans normal-case tracking-normal"
            >
              <option value="all">All categories</option>
              {(Object.keys(SATELLITE_CATEGORY_LABELS) as SatelliteCategory[]).map((category) => (
                <option key={category} value={category}>
                  {SATELLITE_CATEGORY_LABELS[category]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5 text-[9px] uppercase tracking-[0.1em] text-ink-faint">
            Status
            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as "all" | OperationalStatus)}
              className="cf-input w-full cursor-pointer font-sans normal-case tracking-normal"
            >
              <option value="all">All statuses</option>
              <option value="operational">Operational</option>
              <option value="degraded">Degraded</option>
              <option value="offline">Offline</option>
            </select>
          </label>
        </div>
        <div className="text-[9px] text-ink-faint">
          Showing {filtered.length} of {satellites.length} satellites
        </div>
      </div>

      {editingSatellite !== undefined ? (
        <div className="mt-2 rounded-md border border-accent/30 bg-accent/[0.04] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-accent-strong">
              Edit {editingSatellite.name}
            </h4>
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="cursor-pointer text-[10px] text-ink-faint hover:text-ink"
            >
              Close
            </button>
          </div>
          <SatelliteForm
            key={editingSatellite.id}
            satellite={editingSatellite}
            submitLabel="Apply changes"
            onCancel={() => setEditingId(null)}
            onSubmit={(configuration) => {
              let valid;
              try {
                valid = createConfiguredSatellite(editingSatellite.id, configuration);
              } catch (error) {
                return error instanceof Error ? error.message : "Invalid satellite parameters.";
              }
              const orbitChanged = orbitSignature(editingSatellite) !== JSON.stringify(valid.orbit);
              const changes = changesFromSatellite(editingSatellite, valid);
              if (
                editingSatellite.status !== "offline" &&
                Math.min(editingSatellite.currentPowerWh, valid.powerCapacityWh) <
                  valid.operationalPowerThresholdWh
              ) {
                return `Battery would fall below the operational threshold (${valid.operationalPowerThresholdWh.toFixed(0)} Wh). Restore power or lower the threshold first.`;
              }
              if (orbitChanged) {
                const orbitOutcome = useSimulationStore
                  .getState()
                  .modifyOrbit(editingSatellite.id, valid.orbit);
                if (!orbitOutcome.accepted) {
                  return orbitOutcome.reason;
                }
              }
              if (Object.keys(changes).length > 0) {
                const outcome = updateSatellite(editingSatellite.id, changes);
                if (!outcome.accepted) {
                  return outcome.reason;
                }
              }
              if (!orbitChanged && Object.keys(changes).length === 0) {
                return "No changes to apply.";
              }
              setEditingId(null);
              notify({
                kind: "success",
                message: `${valid.name} updated.`,
                detail: orbitChanged ? "Orbit and parameters changed; links recalculated." : "Parameters changed; links recalculated.",
              });
              return null;
            }}
          />
        </div>
      ) : null}

      {adding ? (
        <div className="mt-2 rounded-md border border-line/70 bg-panel/30 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Add satellite
            </h4>
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="cursor-pointer text-[10px] text-ink-faint hover:text-ink"
            >
              Close
            </button>
          </div>
          <SatelliteForm
            submitLabel="Add satellite"
            onCancel={() => setAdding(false)}
            onSubmit={(configuration) => {
              const id = createSatelliteId(satellites.map((satellite) => satellite.id));
              let definition;
              try {
                definition = createConfiguredSatellite(id, configuration);
              } catch (error) {
                return error instanceof Error ? error.message : "Invalid satellite parameters.";
              }
              const outcome = addSatellite(definition);
              if (!outcome.accepted) {
                return outcome.reason;
              }
              selectEntity({ kind: "satellite", id });
              setAdding(false);
              notify({
                kind: "success",
                message: `${definition.name} added.`,
                detail: `Assigned id ${id}; network links recalculated.`,
              });
              return null;
            }}
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => {
            setAdding(true);
            setEditingId(null);
          }}
          className="cf-btn cf-btn-primary mt-2.5 h-8 w-full font-medium"
        >
          <Plus aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.75} />
          Add satellite
        </button>
      )}

      {satellites.length === 0 ? (
        <p className="mt-3 text-[10px] leading-relaxed text-ink-faint">
          No satellites in this scenario. Add one to start creating orbital tracks and links.
        </p>
      ) : filtered.length === 0 ? (
        <p className="mt-3 text-[10px] leading-relaxed text-ink-faint">
          No satellites match the current search and filters.
        </p>
      ) : (
        <ul className="mt-2.5 space-y-1" aria-label="Satellite list">
          {filtered.map((satellite) => {
            const isSelected =
              selectedEntity?.kind === "satellite" && selectedEntity.id === satellite.id;
            const offline = satellite.status === "offline";
            return (
              <li
                key={satellite.id}
                className={cn(
                  "flex items-center gap-1 rounded border px-1.5 py-1 transition-colors",
                  isSelected
                    ? "border-accent/40 bg-accent/10"
                    : "border-line/60 bg-void/25 hover:border-line",
                )}
              >
                <button
                  type="button"
                  onClick={() => selectEntity({ kind: "satellite", id: satellite.id })}
                  aria-pressed={isSelected}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded px-1 py-1 text-left"
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: SATELLITE_CATEGORY_COLORS[satellite.category] }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block truncate text-[10px] font-medium", isSelected ? "text-ink" : "text-ink-muted")}>
                      {satellite.name}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[9px] text-ink-faint">
                      {satellite.id} · {SATELLITE_CATEGORY_LABELS[satellite.category]}
                    </span>
                  </span>
                  <StatusBadge status={satellite.status} />
                </button>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => handleToggle(satellite)}
                    aria-label={offline ? `Restore satellite ${satellite.name}` : `Disable satellite ${satellite.name}`}
                    title={offline ? "Restore" : "Disable"}
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/[0.06] hover:text-ink"
                  >
                    {offline ? (
                      <Power aria-hidden="true" className="h-3 w-3" />
                    ) : (
                      <PowerOff aria-hidden="true" className="h-3 w-3" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(satellite.id);
                      setAdding(false);
                    }}
                    aria-label={`Edit satellite ${satellite.name}`}
                    title="Edit"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-white/[0.06] hover:text-ink"
                  >
                    <Pencil aria-hidden="true" className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRemoveTarget(satellite)}
                    aria-label={`Remove satellite ${satellite.name}`}
                    title="Remove"
                    className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-ink-faint transition-colors hover:bg-danger/15 hover:text-danger"
                  >
                    <Trash2 aria-hidden="true" className="h-3 w-3" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-2.5 text-[10px] leading-relaxed text-ink-faint">
        <SatelliteIcon aria-hidden="true" className="mr-1 inline h-3 w-3 align-[-2px]" />
        Select a satellite to inspect it in the scene or edit its orbit. Add, edit, disable, restore,
        and remove actions dispatch validated engine events.
      </p>

      <ConfirmDialog
        open={removeTarget !== null}
        title={removeTarget === null ? "Remove satellite?" : `Remove ${removeTarget.name}?`}
        description="The satellite and its incident links are removed from the running simulation. Other satellites and your baseline scenario stay unchanged."
        confirmLabel="Remove satellite"
        onConfirm={handleRemove}
        onCancel={() => setRemoveTarget(null)}
      />
    </section>
  );
}

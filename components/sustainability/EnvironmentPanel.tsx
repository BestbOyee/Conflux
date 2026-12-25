"use client";

import { useEffect, useMemo, useState } from "react";
import { Database, Layers, RefreshCcw, Search, ShieldAlert, X } from "lucide-react";
import type { CatalogGroupId, RealSatelliteCategory } from "@/types/realWorld";
import type { OrbitalObject, OrbitalObjectFilter } from "@/types/sustainability";
import { useSustainabilityStore } from "@/store/sustainabilityStore";
import { cn } from "@/lib/utils/cn";
import {
  SUSTAINABILITY_CATEGORY_COLORS,
  SUSTAINABILITY_CATEGORY_SHAPES,
  SUSTAINABILITY_LEGEND,
  categoryLabel,
  originLabel,
} from "@/lib/sustainability/catalog/ObjectClassification";
import { filterOrbitalObjects } from "@/lib/sustainability/catalog/OrbitalObjectRegistry";
import { computeOrbitalDensity } from "@/lib/sustainability/environment/OrbitalDensity";
import {
  catalogIsSampled,
  catalogSamplingNote,
  regionForObject,
  summarizeOrbitalEnvironment,
} from "@/lib/sustainability/environment/OrbitalEnvironment";
import { ORBITAL_REGION_DEFINITIONS, regionShortLabel } from "@/lib/sustainability/environment/OrbitalRegions";
import {
  freshnessForObjectAt,
  objectOrbitalParameters,
  propagateOrbitalObject,
} from "@/lib/sustainability/propagation/ObjectPropagation";
import { eciToGeodetic } from "@/lib/simulation/space/coordinateTransforms";
import { Collapsible } from "@/components/ui/Collapsible";
import {
  BadgeChip,
  ConceptLinkButton,
  DataLabelBadge,
  DataRow,
  EmptyNote,
  FreshnessBadge,
  InlineNotice,
  LabelMuted,
  NumberField,
  OptionalNumberField,
  SectionCard,
  SelectField,
  ToggleRow,
  formatAge,
  formatKm,
  formatNumber,
  formatPercentFraction,
  formatUtc,
  formatUtcShort,
  smallButtonClass,
  smallInputClass,
} from "./ui";

type EnvironmentSubTab = "catalog" | "density" | "debris";

const GROUP_OPTIONS: readonly { value: string; label: string }[] = [
  { value: "", label: "Curated catalog (default, ~20 records)" },
  { value: "active", label: "CelesTrak · active satellites (sampled up to 300)" },
  { value: "debris", label: "CelesTrak · cataloged debris (sampled up to 300)" },
  { value: "rocket-bodies", label: "CelesTrak · rocket bodies (sampled up to 300)" },
  { value: "cosmos-2251-debris", label: "CelesTrak · Cosmos 2251 debris" },
  { value: "iridium-33-debris", label: "CelesTrak · Iridium 33 debris" },
  { value: "fengyun-1c-debris", label: "CelesTrak · Fengyun-1C debris" },
];

const TLE_IMPORT_CATEGORIES: readonly { value: RealSatelliteCategory; label: string }[] = [
  { value: "communication", label: "Communication satellite" },
  { value: "navigation", label: "Navigation satellite" },
  { value: "earth-observation", label: "Earth observation satellite" },
  { value: "weather", label: "Weather satellite" },
  { value: "scientific-research", label: "Scientific research satellite" },
  { value: "space-station", label: "Space station" },
  { value: "cataloged-debris", label: "Cataloged debris (user-import assumption)" },
  { value: "rocket-body", label: "Rocket body (user-import assumption)" },
  { value: "inactive-satellite", label: "Inactive satellite (user-import assumption)" },
  { value: "other-object", label: "Other orbital object" },
];

const DEBRIS_EVENT_OPTIONS: readonly { value: string; label: string }[] = [
  { value: "satellite-breakup", label: "Satellite breakup" },
  { value: "rocket-body-fragmentation", label: "Rocket-body fragmentation" },
  { value: "collision-generated", label: "Collision-generated debris (hypothetical event)" },
  { value: "deliberate-release", label: "Deliberately simulated debris release" },
];

function shapeGlyph(shape: "sphere" | "octahedron" | "box"): string {
  return shape === "box" ? "■" : shape === "octahedron" ? "◆" : "●";
}

function EnvironmentLegend() {
  return (
    <div className="grid gap-1 sm:grid-cols-2">
      {SUSTAINABILITY_LEGEND.map((entry) => (
        <div
          key={entry.category}
          className="flex items-start gap-1.5 rounded border border-line/60 bg-void/25 px-2 py-1.5"
        >
          <span
            aria-hidden="true"
            className="mt-0.5 text-[11px] leading-none"
            style={{ color: entry.color }}
          >
            {shapeGlyph(entry.shape)}
          </span>
          <span className="min-w-0">
            <span className="block text-[9px] font-medium text-ink">{entry.label}</span>
            <span className="block text-[8px] leading-snug text-ink-faint">{entry.description}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

function selectedFreshnessText(object: OrbitalObject, unixSeconds: number): string {
  if (object.origin === "hypothetical") return "Not applicable to simulated objects";
  const freshness = freshnessForObjectAt(object, unixSeconds);
  return `${freshness.status} · elements ${formatAge(freshness.elementAgeSeconds)} old · retrieved ${formatAge(freshness.retrievalAgeSeconds)} ago`;
}

function ObjectInspector({
  object,
  unixSeconds,
  compareObject,
}: {
  object: OrbitalObject;
  unixSeconds: number;
  compareObject: OrbitalObject | null;
}) {
  const selectObject = useSustainabilityStore((state) => state.selectObject);
  const setCompareObjectId = useSustainabilityStore((state) => state.setCompareObjectId);
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const objects = useMemo(
    () => [...realObjects, ...hypotheticalObjects, ...debrisFragmentObjects],
    [realObjects, hypotheticalObjects, debrisFragmentObjects],
  );
  const propagated = useMemo(
    () => propagateOrbitalObject(object, unixSeconds),
    [object, unixSeconds],
  );
  const parameters = objectOrbitalParameters(object);
  const freshness = freshnessForObjectAt(object, unixSeconds);
  const geodetic =
    propagated.state === null ? null : eciToGeodetic(propagated.state.positionEciMeters, unixSeconds);
  const speed =
    propagated.state === null
      ? null
      : Math.hypot(
          propagated.state.velocityEciMetersPerSecond.x,
          propagated.state.velocityEciMetersPerSecond.y,
          propagated.state.velocityEciMetersPerSecond.z,
        );
  const region = regionForObject(object);
  const physical = object.physicalProperties;
  const compareOptions = [
    { value: "", label: "Select an object to compare…" },
    ...objects
      .filter((entry) => entry.id !== object.id)
      .slice(0, 400)
      .map((entry) => ({
        value: entry.id,
        label: `${entry.name} · ${entry.origin === "real-catalog" ? "REAL" : "HYPOTHETICAL"}`,
      })),
  ];
  return (
    <div className="rounded-md border border-line bg-void/30 p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="truncate text-[12px] font-semibold text-ink">{object.name}</h3>
            <SupBadge origin={object.origin} />
            <BadgeChip tone={object.origin === "real-catalog" ? "real" : "sim"}>
              {originLabel(object.origin)}
            </BadgeChip>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] text-ink-faint">
            <span>{categoryLabel(object.objectCategory)}</span>
            <span>
              {object.noradCatalogId !== null ? `NORAD ${object.noradCatalogId}` : "No real catalog id"}
            </span>
            <span>{object.internationalDesignator ?? "No international designator"}</span>
            <FreshnessBadge status={freshness.status} />
          </div>
        </div>
        <button
          type="button"
          onClick={() => selectObject(null)}
          aria-label="Close object inspector"
          className={smallButtonClass()}
        >
          <X aria-hidden="true" className="h-3 w-3" />
        </button>
      </div>

      <div className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-2">
        <dl>
          <DataRow label="Category" value={`${categoryLabel(object.objectCategory)} (${object.objectCategory})`} />
          <DataRow label="Orbital region" value={region === "unclassified" ? "Unclassified" : regionShortLabel(region)} badge="CALCULATED" />
          <DataRow label="Mean altitude" value={parameters !== null ? formatKm(parameters.meanAltitudeKm * 1_000) : "Unavailable"} badge="CALCULATED" />
          <DataRow label="Inclination" value={parameters !== null ? `${parameters.inclinationDeg.toFixed(2)}°` : "Unavailable"} />
          <DataRow label="Eccentricity" value={parameters !== null ? parameters.eccentricity.toFixed(5) : "Unavailable"} />
          <DataRow label="Period" value={parameters !== null ? `${(parameters.orbitalPeriodSeconds / 60).toFixed(2)} min` : "Unavailable"} />
          <DataRow label="Apogee / perigee" value={object.derived !== null ? `${formatKm(object.derived.apogeeAltitudeMeters)} / ${formatKm(object.derived.perigeeAltitudeMeters)}` : "Unavailable"} />
        </dl>
        <dl>
          <DataRow label="Propagation status" value={object.propagationStatus} />
          <DataRow label="Validation status" value={object.validationStatus} />
          <DataRow label="Operational status" value={`${object.operationalStatus}${object.operationalStatusSource !== null ? " (source supplied)" : ""}`} />
          <DataRow
            label="Position at requested time"
            value={
              propagated.state === null
                ? propagated.error ?? "Propagation failed"
                : geodetic !== null
                  ? `${((geodetic.latitudeRad * 180) / Math.PI).toFixed(2)}°, ${((geodetic.longitudeRad * 180) / Math.PI).toFixed(2)}° · ${formatKm(geodetic.altitudeMeters)}`
                  : "Unavailable"
            }
            badge="CALCULATED"
          />
          <DataRow label="Speed" value={speed !== null ? `${formatNumber(speed / 1_000, 2)} km/s` : "—"} badge="CALCULATED" />
          <DataRow label="Source" value={object.origin === "real-catalog" ? object.source?.source.name ?? "Unknown source" : "CONFLUX hypothetical / simulated"} />
          <DataRow label="Classification source" value={object.classificationSource} />
          <DataRow label="Data freshness" value={selectedFreshnessText(object, unixSeconds)} />
        </dl>
      </div>

      <div className="mt-2 rounded border border-line/70 bg-void/25 p-2">
        <div className="text-[9px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
          Physical properties ·{" "}
          {physical === null ||
          (physical.estimatedMassKg === null &&
            physical.dimensionsMeters === null &&
            physical.crossSectionAreaM2 === null &&
            physical.radarCrossSectionM2 === null)
            ? "UNAVAILABLE"
            : "source-supplied"}
        </div>
        {physical === null ? (
          <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
            No physical properties are available for this object. CONFLUX does not invent mass, dimensions or
            cross-section.
          </p>
        ) : (
          <dl className="mt-1 grid gap-x-4 sm:grid-cols-2">
            <DataRow label="Estimated mass" value={physical.estimatedMassKg !== null ? `${formatNumber(physical.estimatedMassKg, 1)} kg` : "Unavailable"} />
            <DataRow label="Dimensions" value={physical.dimensionsMeters ?? "Unavailable"} />
            <DataRow label="Cross-sectional area" value={physical.crossSectionAreaM2 !== null ? `${formatNumber(physical.crossSectionAreaM2, 2)} m²` : "Unavailable"} />
            <DataRow label="Radar cross-section" value={physical.radarCrossSectionM2 !== null ? `${formatNumber(physical.radarCrossSectionM2, 2)} m²` : "Unavailable"} />
          </dl>
        )}
        {physical !== null ? <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">{physical.sourceNote}</p> : null}
      </div>

      {object.origin === "hypothetical" && object.hypotheticalProvenance !== null ? (
        <p className="mt-1.5 rounded border border-violet-400/30 bg-violet-400/[0.06] px-2 py-1.5 text-[9px] leading-relaxed text-violet-100">
          {object.hypotheticalProvenance.note} Generator: {object.hypotheticalProvenance.generator}
          {object.hypotheticalProvenance.seed !== null ? ` · seed ${object.hypotheticalProvenance.seed}` : ""}
          {object.parentEventId !== null ? ` · parent event ${object.parentEventId}` : ""}
          {object.sizeClass !== null ? ` · size class ${object.sizeClass} (ASSUMED)` : ""}
        </p>
      ) : null}

      <div className="mt-2">
        <SelectField
          label="Compare with another loaded object"
          value={compareObject?.id ?? ""}
          onChange={(value) => setCompareObjectId(value === "" ? null : value)}
          options={compareOptions}
        />
        {compareObject !== null ? (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[380px] border-collapse text-[9px]">
              <caption className="pb-1 text-left text-[9px] text-ink-faint">
                Two-object comparison · values calculated from loaded records
              </caption>
              <thead>
                <tr className="border-b border-line text-left text-ink-faint">
                  <th className="py-1 pr-2 font-medium">Field</th>
                  <th className="py-1 pr-2 font-medium">{object.name}</th>
                  <th className="py-1 font-medium">{compareObject.name}</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ["Category", categoryLabel(object.objectCategory), categoryLabel(compareObject.objectCategory)],
                    ["Origin", originLabel(object.origin), originLabel(compareObject.origin)],
                    ["Region", regionForObject(object) === "unclassified" ? "Unclassified" : regionShortLabel(regionForObject(object)), regionForObject(compareObject) === "unclassified" ? "Unclassified" : regionShortLabel(regionForObject(compareObject))],
                    ["Mean altitude", parameters !== null ? formatKm(parameters.meanAltitudeKm * 1_000) : "Unavailable", (() => { const p = objectOrbitalParameters(compareObject); return p !== null ? formatKm(p.meanAltitudeKm * 1_000) : "Unavailable"; })()],
                    ["Inclination", parameters !== null ? `${parameters.inclinationDeg.toFixed(2)}°` : "Unavailable", (() => { const p = objectOrbitalParameters(compareObject); return p !== null ? `${p.inclinationDeg.toFixed(2)}°` : "Unavailable"; })()],
                    ["Eccentricity", parameters !== null ? parameters.eccentricity.toFixed(5) : "Unavailable", (() => { const p = objectOrbitalParameters(compareObject); return p !== null ? p.eccentricity.toFixed(5) : "Unavailable"; })()],
                    ["Period", parameters !== null ? `${(parameters.orbitalPeriodSeconds / 60).toFixed(2)} min` : "Unavailable", (() => { const p = objectOrbitalParameters(compareObject); return p !== null ? `${(p.orbitalPeriodSeconds / 60).toFixed(2)} min` : "Unavailable"; })()],
                    ["Freshness", freshnessForObjectAt(object, unixSeconds).status, freshnessForObjectAt(compareObject, unixSeconds).status],
                    ["Data source", object.origin === "real-catalog" ? object.source?.source.name ?? "Unknown" : "Hypothetical", compareObject.origin === "real-catalog" ? compareObject.source?.source.name ?? "Unknown" : "Hypothetical"],
                  ] as const
                ).map(([label, left, right]) => (
                  <tr key={label} className="border-b border-line/50 align-top">
                    <td className="py-1 pr-2 text-ink-faint">{label}</td>
                    <td className="break-words py-1 pr-2 font-mono text-ink">{left}</td>
                    <td className="break-words py-1 font-mono text-ink">{right}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function SupBadge({ origin }: { origin: OrbitalObject["origin"] }) {
  return origin === "real-catalog" ? (
    <DataLabelBadge label="REAL DATA" />
  ) : (
    <BadgeChip tone="sim">HYPOTHETICAL · SIMULATED</BadgeChip>
  );
}

function CatalogTab() {
  const catalogStatus = useSustainabilityStore((state) => state.catalogStatus);
  const catalogGroup = useSustainabilityStore((state) => state.catalogGroup);
  const catalogDelivery = useSustainabilityStore((state) => state.catalogDelivery);
  const catalogDegraded = useSustainabilityStore((state) => state.catalogDegraded);
  const catalogMessage = useSustainabilityStore((state) => state.catalogMessage);
  const catalogErrors = useSustainabilityStore((state) => state.catalogErrors);
  const realCatalog = useSustainabilityStore((state) => state.realCatalog);
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const hypotheticalPopulationLoaded = useSustainabilityStore((state) => state.hypotheticalPopulationLoaded);
  const hypotheticalError = useSustainabilityStore((state) => state.hypotheticalError);
  const filter = useSustainabilityStore((state) => state.filter);
  const selectedObjectId = useSustainabilityStore((state) => state.selectedObjectId);
  const compareObjectId = useSustainabilityStore((state) => state.compareObjectId);
  const screeningSelectedIds = useSustainabilityStore((state) => state.screeningSelectedIds);
  const unixSeconds = useSustainabilityStore((state) => state.unixSeconds);
  const loadRealCatalog = useSustainabilityStore((state) => state.loadRealCatalog);
  const importRealTle = useSustainabilityStore((state) => state.importRealTle);
  const loadHypotheticalPopulation = useSustainabilityStore((state) => state.loadHypotheticalPopulation);
  const clearHypotheticalObjects = useSustainabilityStore((state) => state.clearHypotheticalObjects);
  const addHypotheticalObject = useSustainabilityStore((state) => state.addHypotheticalObject);
  const setFilter = useSustainabilityStore((state) => state.setFilter);
  const toggleCategoryFilter = useSustainabilityStore((state) => state.toggleCategoryFilter);
  const resetFilters = useSustainabilityStore((state) => state.resetFilters);
  const selectObject = useSustainabilityStore((state) => state.selectObject);
  const toggleScreeningObject = useSustainabilityStore((state) => state.toggleScreeningObject);

  const [listLimit, setListLimit] = useState(60);
  const [searchText, setSearchText] = useState(filter.searchQuery);
  const [tleText, setTleText] = useState("");
  const [tleCategory, setTleCategory] = useState<RealSatelliteCategory>("communication");
  const [hypoName, setHypoName] = useState("User satellite");
  const [hypoAltitudeKm, setHypoAltitudeKm] = useState(600);
  const [hypoEccentricity, setHypoEccentricity] = useState(0.001);
  const [hypoInclinationDeg, setHypoInclinationDeg] = useState(53);
  const [hypoRaanDeg, setHypoRaanDeg] = useState(0);
  const [hypoArgPerigeeDeg, setHypoArgPerigeeDeg] = useState(0);
  const [hypoMeanAnomalyDeg, setHypoMeanAnomalyDeg] = useState(0);
  const [hypoMessage, setHypoMessage] = useState<string | null>(null);

  const allObjects = useMemo(
    () => [...realObjects, ...hypotheticalObjects, ...debrisFragmentObjects],
    [realObjects, hypotheticalObjects, debrisFragmentObjects],
  );
  const visibleObjects = useMemo(
    () => filterOrbitalObjects(allObjects, filter),
    [allObjects, filter],
  );
  const selectedObject = allObjects.find((object) => object.id === selectedObjectId) ?? null;
  const compareObject = allObjects.find((object) => object.id === compareObjectId) ?? null;
  const samplingNote = catalogSamplingNote(realCatalog);
  const sampled = catalogIsSampled(realCatalog);
  const visibleSlice = visibleObjects.slice(0, listLimit);
  const screeningSet = useMemo(() => new Set(screeningSelectedIds), [screeningSelectedIds]);

  return (
    <div className="space-y-2.5">
      <SectionCard
        title="Real catalog & data source"
        subtitle="Phase 12 adapters and provenance reused unchanged. Group queries classify objects from the named source group; captured data is never labeled live unless freshly retrieved."
        right={<BadgeChip tone={catalogDegraded ? "warn" : "neutral"}>{catalogDelivery ?? "not loaded"}</BadgeChip>}
      >
        <div className="flex flex-wrap items-end gap-2">
          <SelectField
            label="Catalog selection"
            className="min-w-[220px] flex-1"
            value={catalogGroup ?? ""}
            disabled={catalogStatus === "loading"}
            onChange={(value) => {
              const group = value === "" ? null : (value as CatalogGroupId);
              void loadRealCatalog({ group, sourceId: "celestrak", forceRefresh: false });
            }}
            options={GROUP_OPTIONS}
          />
          <button
            type="button"
            onClick={() => void loadRealCatalog({ group: catalogGroup, forceRefresh: true })}
            disabled={catalogStatus === "loading"}
            className={smallButtonClass()}
          >
            <RefreshCcw aria-hidden="true" className={cn("h-3 w-3", catalogStatus === "loading" && "animate-spin")} />
            {catalogStatus === "loading" ? "Loading…" : "Load / refresh"}
          </button>
        </div>
        {catalogMessage.length > 0 ? (
          <p className="mt-1.5 rounded border border-line bg-void/25 px-2 py-1.5 text-[9px] leading-relaxed text-ink-muted">
            {catalogMessage}
          </p>
        ) : null}
        {catalogDegraded ? (
          <div className="mt-1.5">
            <InlineNotice tone="warn">
              Degraded / fallback data. Cached or bundled data is never presented as fresh. Group-specific
              debris queries are unavailable in the bundled offline snapshot.
            </InlineNotice>
          </div>
        ) : null}
        {catalogErrors.length > 0 ? (
          <ul className="mt-1.5 list-disc space-y-0.5 rounded border border-warn/30 bg-warn/[0.04] px-5 py-1.5 text-[9px] leading-relaxed text-warn">
            {catalogErrors.slice(0, 4).map((error, index) => (
              <li key={`${index}-${error}`}>{error}</li>
            ))}
          </ul>
        ) : null}
        {realCatalog !== null ? (
          <div className="mt-1.5 grid gap-x-3 gap-y-0.5 text-[9px] text-ink-faint sm:grid-cols-2">
            <span>
              Source: <span className="text-ink-muted">{realCatalog.source.name}</span>
            </span>
            <span>
              Records: <span className="font-mono text-ink-muted">{realCatalog.records.length}</span> real catalog objects
            </span>
            <span>
              Retrieved: <span className="font-mono text-ink-muted">{formatUtc(realCatalog.retrievedAtUnixSeconds)}</span>
            </span>
            <span className="flex flex-wrap items-center gap-1">
              Catalog freshness: <FreshnessBadge status={realCatalog.freshness.status} />{" "}
              <span className="font-mono">{formatAge(realCatalog.freshness.elementAgeSeconds)} element age (oldest)</span>
            </span>
            {sampled ? <span className="sm:col-span-2 text-warn">{samplingNote}</span> : null}
          </div>
        ) : (
          <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
            Load the curated real catalog or a CelesTrak object group. Network group data may fall back to the
            bundled snapshot; in that case no group-specific debris is present.
          </p>
        )}
        {catalogGroup !== null ? (
          <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
            Selected group: <span className="font-mono text-ink-muted">{catalogGroup}</span>. Classification comes from the
            CelesTrak group name; operation status is not independently verified. Large groups are capped at 300
            records and labeled as a sampled dataset.
          </p>
        ) : null}

        <Collapsible
          title="Import local TLE records"
          description="Reuses the Phase 12 TLE parser and checksum validation. Imported classification is a user assumption."
          className="mt-2"
        >
          <textarea
            value={tleText}
            onChange={(event) => setTleText(event.target.value)}
            rows={4}
            aria-label="TLE lines to import"
            placeholder={"ISS (ZARYA)\n1 25544U 98067A   ...\n2 25544  51.6400 ..."}
            className="w-full rounded border border-line bg-void/50 p-2 font-mono text-[9px] text-ink outline-none focus:border-accent/60"
          />
          <div className="mt-1 flex flex-wrap items-end gap-2">
            <SelectField
              label="Default object category"
              className="min-w-[200px] flex-1"
              value={tleCategory}
              onChange={(value) => setTleCategory(value as RealSatelliteCategory)}
              options={TLE_IMPORT_CATEGORIES}
            />
            <button
              type="button"
              onClick={() => {
                importRealTle(tleText, tleCategory);
              }}
              className={smallButtonClass()}
            >
              Import TLE
            </button>
          </div>
        </Collapsible>
      </SectionCard>

      <SectionCard
        title="Hypothetical objects & exploration population"
        subtitle="Clearly labeled SIMULATED objects. They are isolated from real catalog records and never overwrite saved designs."
        right={
          hypotheticalPopulationLoaded || hypotheticalObjects.length > 0 ? (
            <BadgeChip tone="sim">{hypotheticalObjects.length} hypothetical</BadgeChip>
          ) : null
        }
      >
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => loadHypotheticalPopulation()}
            className={smallButtonClass()}
            title="Loads a deterministic 36-object hypothetical population (SIMULATED, not real catalog data)"
          >
            <Database aria-hidden="true" className="h-3 w-3" />
            Load hypothetical population
          </button>
          <button
            type="button"
            onClick={() => clearHypotheticalObjects()}
            disabled={hypotheticalObjects.length === 0}
            className={smallButtonClass()}
          >
            Clear hypothetical objects
          </button>
        </div>
        <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
          The hypothetical population is a 36-object deterministic exploration dataset created for CONFLUX
          (36 objects across LEO/MEO/GEO bands). It is not real catalog data and its counts describe only that
          dataset.
        </p>
        <Collapsible title="Create a hypothetical satellite" description="Inputs are validated; no silent clamping." className="mt-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block">
              <span className="mb-0.5 block text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">Name</span>
              <input
                type="text"
                value={hypoName}
                onChange={(event) => setHypoName(event.target.value)}
                className={smallInputClass()}
              />
            </label>
            <NumberField label="Mean altitude" value={hypoAltitudeKm} onCommit={setHypoAltitudeKm} min={160} max={100000} step={10} unit="km" />
            <NumberField label="Eccentricity" value={hypoEccentricity} onCommit={setHypoEccentricity} min={0} max={0.9} step={0.001} />
            <NumberField label="Inclination" value={hypoInclinationDeg} onCommit={setHypoInclinationDeg} min={0} max={180} step={0.5} unit="deg" />
            <NumberField label="RAAN" value={hypoRaanDeg} onCommit={setHypoRaanDeg} min={-3600} max={3600} step={1} unit="deg" />
            <NumberField label="Argument of periapsis" value={hypoArgPerigeeDeg} onCommit={setHypoArgPerigeeDeg} min={-3600} max={3600} step={1} unit="deg" />
            <NumberField label="Mean anomaly at epoch" value={hypoMeanAnomalyDeg} onCommit={setHypoMeanAnomalyDeg} min={-3600} max={3600} step={1} unit="deg" />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const ok = addHypotheticalObject({
                  id: "",
                  name: hypoName,
                  epochUnixSeconds: Math.floor(unixSeconds),
                  semiMajorAxisMeters: (6_371 + hypoAltitudeKm) * 1_000,
                  eccentricity: hypoEccentricity,
                  inclinationDeg: hypoInclinationDeg,
                  raanDeg: hypoRaanDeg,
                  argumentOfPeriapsisDeg: hypoArgPerigeeDeg,
                  meanAnomalyDeg: hypoMeanAnomalyDeg,
                });
                setHypoMessage(ok ? "Hypothetical satellite created (SIMULATED, isolated)." : null);
              }}
              className={smallButtonClass()}
            >
              Create hypothetical satellite
            </button>
            <LabelMuted>Orbit epoch is the current workspace time. Propagation uses the documented two-body Kepler model.</LabelMuted>
          </div>
          {hypoMessage !== null ? <p className="mt-1 text-[9px] text-signal">{hypoMessage}</p> : null}
          {hypotheticalError !== null ? <p className="mt-1 text-[9px] text-warn">{hypotheticalError}</p> : null}
        </Collapsible>
      </SectionCard>

      <SectionCard
        title="Object catalog & filters"
        subtitle="Search by name, catalog id, designator or category, and filter by orbit properties. Filters drive the list, 3D view and density calculation."
        right={
          <span className="font-mono text-[9px] text-ink-muted">
            {visibleObjects.length} / {allObjects.length} shown
          </span>
        }
      >
        <div className="flex flex-wrap items-end gap-2">
          <label className="block min-w-[180px] flex-1">
            <span className="mb-0.5 block text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">Search</span>
            <span className="flex items-center gap-1 rounded border border-line bg-void/50 px-2 focus-within:border-accent/60">
              <Search aria-hidden="true" className="h-3 w-3 shrink-0 text-ink-faint" />
              <input
                type="search"
                value={searchText}
                placeholder="Name, NORAD id, designator, category…"
                aria-label="Search orbital objects"
                onChange={(event) => {
                  setSearchText(event.target.value);
                  setFilter({ searchQuery: event.target.value });
                  setListLimit(60);
                }}
                className="h-7 w-full min-w-0 bg-transparent text-[10px] text-ink outline-none"
              />
            </span>
          </label>
          <SelectField
            label="Origin"
            value={filter.origin}
            onChange={(value) => setFilter({ origin: value as "all" | "real-catalog" | "hypothetical" })}
            options={[
              { value: "all", label: "All origins" },
              { value: "real-catalog", label: "Real catalog only" },
              { value: "hypothetical", label: "Hypothetical / simulated only" },
            ]}
          />
          <SelectField
            label="Orbital region"
            value={filter.region}
            onChange={(value) => setFilter({ region: value as OrbitalObjectFilter["region"] })}
            options={[
              { value: "all", label: "All regions" },
              ...ORBITAL_REGION_DEFINITIONS.map((definition) => ({
                value: definition.id,
                label: definition.label,
              })),
            ]}
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1">
          <span className="text-[9px] uppercase tracking-[0.08em] text-ink-faint">Categories</span>
          {SUSTAINABILITY_LEGEND.map((entry) => {
            const active = filter.categories.includes(entry.category);
            return (
              <button
                key={entry.category}
                type="button"
                aria-pressed={active}
                onClick={() => toggleCategoryFilter(entry.category)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] transition-colors",
                  active
                    ? "border-accent/50 bg-accent/15 text-accent-strong"
                    : "border-line text-ink-muted hover:text-ink",
                )}
              >
                <span aria-hidden="true" style={{ color: entry.color }}>
                  {shapeGlyph(entry.shape)}
                </span>
                {entry.label}
              </button>
            );
          })}
          <button type="button" onClick={() => resetFilters()} className="ml-auto cursor-pointer text-[9px] text-ink-faint underline decoration-dotted hover:text-ink-muted">
            Reset filters
          </button>
        </div>

        <Collapsible title="Advanced range filters" description="Altitude, inclination, eccentricity and period ranges. Empty fields mean no bound." className="mt-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <OptionalNumberField label="Min mean altitude" value={filter.minAltitudeKm} onCommit={(value) => setFilter({ minAltitudeKm: value })} min={0} max={1_000_000} step={10} unit="km" />
            <OptionalNumberField label="Max mean altitude" value={filter.maxAltitudeKm} onCommit={(value) => setFilter({ maxAltitudeKm: value })} min={0} max={1_000_000} step={10} unit="km" />
            <OptionalNumberField label="Min inclination" value={filter.minInclinationDeg} onCommit={(value) => setFilter({ minInclinationDeg: value })} min={0} max={180} step={1} unit="deg" />
            <OptionalNumberField label="Max inclination" value={filter.maxInclinationDeg} onCommit={(value) => setFilter({ maxInclinationDeg: value })} min={0} max={180} step={1} unit="deg" />
            <OptionalNumberField label="Max eccentricity" value={filter.maxEccentricity} onCommit={(value) => setFilter({ maxEccentricity: value })} min={0} max={1} step={0.01} />
            <div className="grid grid-cols-2 gap-2">
              <OptionalNumberField label="Min period" value={filter.minPeriodMinutes} onCommit={(value) => setFilter({ minPeriodMinutes: value })} min={0} max={100_000} step={1} unit="min" />
              <OptionalNumberField label="Max period" value={filter.maxPeriodMinutes} onCommit={(value) => setFilter({ maxPeriodMinutes: value })} min={0} max={100_000} step={1} unit="min" />
            </div>
          </div>
        </Collapsible>

        <div className="mt-2">
          {visibleObjects.length === 0 ? (
            <EmptyNote>
              {allObjects.length === 0
                ? "No orbital objects loaded. Load the real-world catalog or a hypothetical population above."
                : "No objects match the current filters. Adjust or reset the filters."}
            </EmptyNote>
          ) : (
            <>
              <ul className="max-h-[290px] space-y-1 overflow-y-auto pr-0.5" aria-label="Orbital object list">
                {visibleSlice.map((object) => {
                  const selected = object.id === selectedObjectId;
                  const region = regionForObject(object);
                  const parameters = objectOrbitalParameters(object);
                  return (
                    <li
                      key={object.id}
                      className={cn(
                        "flex items-start gap-2 rounded border px-2 py-1.5 transition-colors",
                        selected
                          ? "border-sky-400/55 bg-sky-400/[0.07]"
                          : "border-line/60 bg-void/20 hover:border-line-strong",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={screeningSet.has(object.id)}
                        onChange={() => toggleScreeningObject(object.id)}
                        aria-label={`Include ${object.name} in conjunction screening selection`}
                        title="Include in conjunction screening selection"
                        className="mt-0.5 h-3 w-3 shrink-0 accent-cyan-400"
                      />
                      <button
                        type="button"
                        onClick={() => selectObject(object.id)}
                        aria-pressed={selected}
                        className="min-w-0 flex-1 cursor-pointer text-left"
                      >
                        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                          <span
                            aria-hidden="true"
                            className="text-[11px] leading-none"
                            style={{ color: SUSTAINABILITY_CATEGORY_COLORS[object.objectCategory] }}
                          >
                            {shapeGlyph(SUSTAINABILITY_CATEGORY_SHAPES[object.objectCategory])}
                          </span>
                          <span className="truncate text-[10px] font-medium text-ink">{object.name}</span>
                          {object.origin === "hypothetical" ? <BadgeChip tone="sim">SIM</BadgeChip> : null}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[8px] text-ink-faint">
                          <span>{categoryLabel(object.objectCategory)}</span>
                          <span>
                            {object.noradCatalogId !== null ? `NORAD ${object.noradCatalogId}` : "No catalog id"}
                          </span>
                          <span>{region === "unclassified" ? "Unclassified" : regionShortLabel(region)}</span>
                          <span className="font-mono">
                            {parameters !== null
                              ? `${formatNumber(parameters.meanAltitudeKm, 0)} km · ${parameters.inclinationDeg.toFixed(1)}°`
                              : "orbit unavailable"}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="mt-1 flex items-center justify-between gap-2 text-[9px] text-ink-faint">
                <span>
                  Showing {visibleSlice.length} of {visibleObjects.length} matching objects. 3D markers are capped for performance; counts and density use all matching objects.
                </span>
                {visibleObjects.length > visibleSlice.length ? (
                  <button
                    type="button"
                    onClick={() => setListLimit((current) => current + 60)}
                    className={smallButtonClass()}
                  >
                    Show more
                  </button>
                ) : null}
              </div>
            </>
          )}
        </div>
      </SectionCard>

      {selectedObject !== null ? (
        <SectionCard title="Object inspector" subtitle="Select an object in the list or 3D scene. Values are referenced from the real record or calculated from the propagated state.">
          <ObjectInspector object={selectedObject} unixSeconds={unixSeconds} compareObject={compareObject} />
        </SectionCard>
      ) : (
        <EmptyNote>Select an object in the list or 3D scene to inspect its orbital characteristics, provenance, freshness and physical properties.</EmptyNote>
      )}

      <Collapsible title="Object category legend & classification rules" description="Color and symbol are always paired with text labels. Classification is never inferred from orbital elements.">
        <EnvironmentLegend />
        <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
          Real object classification comes from the named source group or curated catalog grouping. Operational
          status is shown only when a reliable source supplies it. Hypothetical objects and fragments are a
          separate origin with SIMULATED provenance. Physical properties are shown as unavailable unless the
          source supplies them.
        </p>
        <div className="mt-1.5">
          <ConceptLinkButton explanationId="orbital-object-classification" />
        </div>
      </Collapsible>
    </div>
  );
}

function DensityTab() {
  const realCatalog = useSustainabilityStore((state) => state.realCatalog);
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const filter = useSustainabilityStore((state) => state.filter);
  const unixSeconds = useSustainabilityStore((state) => state.unixSeconds);
  const layers = useSustainabilityStore((state) => state.layers);
  const toggleLayer = useSustainabilityStore((state) => state.toggleLayer);
  const markDensityAnalysisViewed = useSustainabilityStore((state) => state.markDensityAnalysisViewed);

  useEffect(() => {
    markDensityAnalysisViewed();
  }, [markDensityAnalysisViewed]);

  const allObjects = useMemo(
    () => [...realObjects, ...hypotheticalObjects, ...debrisFragmentObjects],
    [realObjects, hypotheticalObjects, debrisFragmentObjects],
  );
  const visibleObjects = useMemo(() => filterOrbitalObjects(allObjects, filter), [allObjects, filter]);
  const sampled = catalogIsSampled(realCatalog);
  const samplingNote = catalogSamplingNote(realCatalog);
  const environment = useMemo(
    () => summarizeOrbitalEnvironment(visibleObjects, { atUnixSeconds: unixSeconds, sampledDataset: sampled, sampledNote: samplingNote }),
    [visibleObjects, unixSeconds, sampled, samplingNote],
  );
  const density = useMemo(
    () => computeOrbitalDensity(visibleObjects, { sampledDataset: sampled, sampledNote: samplingNote }),
    [visibleObjects, sampled, samplingNote],
  );
  const topCells = useMemo(
    () => [...density.cells].sort((left, right) => right.count - left.count).slice(0, 12),
    [density.cells],
  );

  return (
    <div className="space-y-2.5">
      <SectionCard
        title="Orbital density analysis"
        subtitle={`Calculated from the currently filtered selection: ${visibleObjects.length} of ${allObjects.length} loaded objects. ${sampled ? "This is a sampled dataset." : "Filters define the evaluated subset."}`}
        right={<BadgeChip tone="calc">CALCULATED</BadgeChip>}
      >
        <div className="rounded border border-line bg-void/25 p-2 text-[9px] leading-relaxed text-ink-muted">
          <div className="font-semibold uppercase tracking-[0.08em] text-ink-faint">How density is measured</div>
          <p className="mt-1">{density.definitionNote}</p>
          <p className="mt-1 text-ink-faint">{density.limitationNote}</p>
          <p className="mt-1 text-ink-faint">{density.sampledNote}</p>
          <p className="mt-1 text-ink-faint">
            Region definitions: LEO apogee ≤ 2,000 km; MEO mean altitude 2,000–35,586 km; GEO belt 35,586–35,986 km;
            High/HEO above the GEO belt or eccentric spread &gt; 5,000 km / e ≥ 0.25. Altitude bands are exploration
            bands only and do not imply similar orbital behavior or collision risk.
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <ConceptLinkButton explanationId="orbital-density" />
            <ConceptLinkButton explanationId="orbital-population" />
          </div>
        </div>
        {sampled ? (
          <p className="mt-1.5 rounded border border-warn/35 bg-warn/[0.05] px-2 py-1 text-[9px] leading-relaxed text-warn">
            Sampled dataset limitation: {samplingNote}
          </p>
        ) : null}

        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[9px] sm:grid-cols-4">
          <div className="rounded border border-line bg-void/30 px-2 py-1.5">
            <div className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">Evaluated objects</div>
            <div className="font-mono text-[14px] text-ink">{density.totalObjects}</div>
          </div>
          <div className="rounded border border-line bg-void/30 px-2 py-1.5">
            <div className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">With orbital data</div>
            <div className="font-mono text-[14px] text-ink">{density.objectsWithOrbitalData}</div>
          </div>
          <div className="rounded border border-line bg-void/30 px-2 py-1.5">
            <div className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">Without orbital data</div>
            <div className="font-mono text-[14px] text-ink">{density.objectsWithoutOrbitalData}</div>
          </div>
          <div className="rounded border border-line bg-void/30 px-2 py-1.5">
            <div className="text-[8px] uppercase tracking-[0.08em] text-ink-faint">Freeze / catalog age</div>
            <div className="font-mono text-[14px] text-ink">{density.sampledDataset ? "sample" : "loaded set"}</div>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <ToggleRow
            checked={layers.densityIndicators}
            onChange={() => toggleLayer("densityIndicators")}
            label="Show density indicator shells in 3D"
            hint="Top non-empty mean-altitude shells (up to 100,000 km altitude) with their calculated objects per million km³. Markers are not scaled by density."
          />
        </div>
      </SectionCard>

      <SectionCard title="Population by orbital region" subtitle="Counts and shares use the filtered selection only. Unclassified objects are listed separately and never redistributed.">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[360px] border-collapse text-[9px]">
            <thead>
              <tr className="border-b border-line text-left text-ink-faint">
                <th className="py-1 pr-2 font-medium">Region</th>
                <th className="py-1 pr-2 text-right font-medium">Objects</th>
                <th className="py-1 pr-2 text-right font-medium">Share</th>
                <th className="py-1 text-right font-medium">Objects / 10⁶ km³</th>
              </tr>
            </thead>
            <tbody>
              {environment.regionCounts.map((region) => {
                const densityEntry = density.densityByRegion.find((entry) => entry.regionId === region.regionId);
                return (
                  <tr key={region.regionId} className="border-b border-line/50">
                    <td className="py-1 pr-2 text-ink-muted">{region.label}</td>
                    <td className="py-1 pr-2 text-right font-mono text-ink">{region.count}</td>
                    <td className="py-1 pr-2 text-right font-mono text-ink-muted">
                      {formatPercentFraction(environment.totalObjects > 0 ? region.count / environment.totalObjects : 0, 1)}
                    </td>
                    <td className="py-1 text-right font-mono text-ink-muted">
                      {densityEntry?.objectsPerMillionKm3 !== null && densityEntry?.objectsPerMillionKm3 !== undefined
                        ? densityEntry.objectsPerMillionKm3.toExponential(2)
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-[8px] leading-relaxed text-ink-faint">
          Region density uses the modeled spherical volume between the documented region mean-altitude bounds. High / HEO
          region density uses the 35,986–500,000 km model band; highly elliptical objects cross regions during each orbit.
        </p>
      </SectionCard>

      <SectionCard title="Altitude distribution (defined shells)" subtitle="Shell volume = 4π × outer radius³ ÷ 3 − 4π × inner radius³ ÷ 3. Density is object count per shell volume, not spatial flux.">
        <div className="max-h-[260px] overflow-auto">
          <table className="w-full min-w-[330px] border-collapse text-[9px]">
            <thead className="sticky top-0 bg-abyss">
              <tr className="border-b border-line text-left text-ink-faint">
                <th className="py-1 pr-2 font-medium">Mean-altitude shell</th>
                <th className="py-1 pr-2 text-right font-medium">Objects</th>
                <th className="py-1 text-right font-medium">Objects / 10⁶ km³</th>
              </tr>
            </thead>
            <tbody>
              {density.altitudeShells.map((shell) => (
                <tr key={shell.label} className={cn("border-b border-line/40", shell.count > 0 && "bg-void/20")}>
                  <td className="py-1 pr-2 text-ink-muted">{shell.label}</td>
                  <td className="py-1 pr-2 text-right font-mono text-ink">{shell.count}</td>
                  <td className="py-1 text-right font-mono text-ink-muted">{shell.objectsPerMillionKm3.toExponential(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Inclination distribution & altitude–inclination cells" subtitle="15° inclination bands and 10° altitude × 15° inclination cells. Cells with zero objects are omitted.">
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="max-h-[190px] overflow-auto rounded border border-line/60">
            <table className="w-full border-collapse text-[9px]">
              <thead className="sticky top-0 bg-abyss">
                <tr className="border-b border-line text-left text-ink-faint">
                  <th className="py-1 pl-2 pr-2 font-medium">Inclination band</th>
                  <th className="py-1 pr-2 text-right font-medium">Objects</th>
                </tr>
              </thead>
              <tbody>
                {density.inclinationBands.map((band) => (
                  <tr key={band.label} className="border-b border-line/40">
                    <td className="py-0.5 pl-2 pr-2 text-ink-muted">{band.label}</td>
                    <td className="py-0.5 pr-2 text-right font-mono text-ink">{band.count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="max-h-[190px] overflow-auto rounded border border-line/60">
            <table className="w-full border-collapse text-[9px]">
              <thead className="sticky top-0 bg-abyss">
                <tr className="border-b border-line text-left text-ink-faint">
                  <th className="py-1 pl-2 pr-2 font-medium">Cell</th>
                  <th className="py-1 pr-2 text-right font-medium">Objects</th>
                </tr>
              </thead>
              <tbody>
                {topCells.length === 0 ? (
                  <tr>
                    <td className="px-2 py-2 text-ink-faint" colSpan={2}>
                      No orbital objects with usable geometry in the current selection.
                    </td>
                  </tr>
                ) : (
                  topCells.map((cell) => (
                    <tr key={`${cell.altitudeBandLabel}-${cell.inclinationBandLabel}`} className="border-b border-line/40">
                      <td className="py-0.5 pl-2 pr-2 text-ink-muted">
                        {cell.altitudeBandLabel} × {cell.inclinationBandLabel}
                      </td>
                      <td className="py-0.5 pr-2 text-right font-mono text-ink">{cell.count}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}

function DebrisTab() {
  const realObjects = useSustainabilityStore((state) => state.realObjects);
  const hypotheticalObjects = useSustainabilityStore((state) => state.hypotheticalObjects);
  const debrisEvents = useSustainabilityStore((state) => state.debrisEvents);
  const debrisFragmentObjects = useSustainabilityStore((state) => state.debrisFragmentObjects);
  const cascadeResult = useSustainabilityStore((state) => state.cascadeResult);
  const cascadeStatus = useSustainabilityStore((state) => state.cascadeStatus);
  const cascadeError = useSustainabilityStore((state) => state.cascadeError);
  const lastDebrisEventId = useSustainabilityStore((state) => state.lastDebrisEventId);
  const debrisError = useSustainabilityStore((state) => state.debrisError);
  const debrisImpactReports = useSustainabilityStore((state) => state.debrisImpactReports);
  const debrisImpactStatus = useSustainabilityStore((state) => state.debrisImpactStatus);
  const debrisImpactError = useSustainabilityStore((state) => state.debrisImpactError);
  const unixSeconds = useSustainabilityStore((state) => state.unixSeconds);
  const selectedObjectId = useSustainabilityStore((state) => state.selectedObjectId);
  const selectObject = useSustainabilityStore((state) => state.selectObject);
  const generateDebrisEventForParent = useSustainabilityStore((state) => state.generateDebrisEventForParent);
  const runDebrisCascade = useSustainabilityStore((state) => state.runDebrisCascade);
  const analyzeDebrisImpact = useSustainabilityStore((state) => state.analyzeDebrisImpact);
  const clearDebrisEvents = useSustainabilityStore((state) => state.clearDebrisEvents);

  const baseObjects = useMemo(() => [...realObjects, ...hypotheticalObjects], [realObjects, hypotheticalObjects]);
  const [parentId, setParentId] = useState("");
  const [eventType, setEventType] = useState("satellite-breakup");
  const [fragmentCount, setFragmentCount] = useState(24);
  const [velocitySpreadMps, setVelocitySpreadMps] = useState(80);
  const [seed, setSeed] = useState(13013);
  const [modelMass, setModelMass] = useState(false);
  const [massPerFragmentKg, setMassPerFragmentKg] = useState(0.5);
  const [maxGenerations, setMaxGenerations] = useState(2);
  const [collisionRadiusMeters, setCollisionRadiusMeters] = useState(50);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);

  const effectiveParentId = parentId.length > 0 && baseObjects.some((object) => object.id === parentId)
    ? parentId
    : selectedObjectId !== null && baseObjects.some((object) => object.id === selectedObjectId)
      ? selectedObjectId
      : baseObjects[0]?.id ?? "";
  const parent = baseObjects.find((object) => object.id === effectiveParentId) ?? null;
  const effectiveEventId =
    selectedEventId !== null && debrisEvents.some((event) => event.id === selectedEventId)
      ? selectedEventId
      : lastDebrisEventId !== null && debrisEvents.some((event) => event.id === lastDebrisEventId)
        ? lastDebrisEventId
        : debrisEvents[0]?.id ?? null;
  const selectedEvent = debrisEvents.find((event) => event.id === effectiveEventId) ?? null;
  const impactReport = selectedEvent === null ? undefined : debrisImpactReports[selectedEvent.id];

  return (
    <div className="space-y-2.5">
      <SectionCard
        title="Hypothetical debris generation"
        subtitle="Deterministic seeded fragmentation of a selected parent object at the current workspace time. This is a SIMULATED event, never a historical event or real debris measurement."
        right={<BadgeChip tone="sim">SIMULATED</BadgeChip>}
      >
        <InlineNotice tone="info">
          Fragments receive seeded RTN velocity perturbations, are checked for bound orbits and re-entry, and are
          propagated with a two-body Kepler state model. Parent objects and real catalog records are not modified.
        </InlineNotice>
        {baseObjects.length === 0 ? (
          <p className="mt-2 text-[10px] leading-relaxed text-warn">
            No parent objects are available. Load the real catalog or a hypothetical population in the Catalog sub-tab first.
          </p>
        ) : (
          <>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <SelectField
                label="Parent object"
                value={effectiveParentId}
                onChange={(value) => setParentId(value)}
                options={baseObjects.slice(0, 400).map((object) => ({
                  value: object.id,
                  label: `${object.name} · ${categoryLabel(object.objectCategory)} · ${object.origin === "real-catalog" ? "REAL" : "HYPOTHETICAL"}`,
                }))}
              />
              <SelectField
                label="Debris event type"
                value={eventType}
                onChange={setEventType}
                options={DEBRIS_EVENT_OPTIONS}
              />
              <NumberField label="Fragment count" value={fragmentCount} onCommit={setFragmentCount} min={1} max={1000} step={1} hint="1–1000 (validated; invalid or re-entering fragments are discarded and counted)" />
              <NumberField label="Velocity spread" value={velocitySpreadMps} onCommit={setVelocitySpreadMps} min={0} max={5000} step={5} unit="m/s" hint="Scale of seeded ±RTN velocity perturbation" />
              <NumberField label="Random seed" value={seed} onCommit={setSeed} min={-2147483648} max={2147483647} step={1} hint="Same seed, parent state and inputs produce the same fragments" />
              <div className="text-[9px] leading-relaxed text-ink-faint">
                <span className="block text-[9px] font-medium uppercase tracking-[0.08em] text-ink-faint">Creation time</span>
                <span className="mt-1 block font-mono text-[10px] text-ink">{formatUtc(unixSeconds)}</span>
                <span>Current workspace simulation time is used for the event epoch.</span>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <ToggleRow
                checked={modelMass}
                onChange={setModelMass}
                label="Model fragment mass (ASSUMED)"
                hint="If off, fragment mass is reported as not modeled."
              />
              {modelMass ? (
                <div className="w-[150px]">
                  <NumberField label="Mass per fragment" value={massPerFragmentKg} onCommit={setMassPerFragmentKg} min={0.0001} max={100000} step={0.1} unit="kg" />
                </div>
              ) : null}
            </div>
            {parent !== null ? (
              <p className="mt-1.5 text-[9px] text-ink-faint">
                Parent: <span className="text-ink-muted">{parent.name}</span> ·{" "}
                {categoryLabel(parent.objectCategory)} · {parent.origin === "real-catalog" ? "REAL CATALOG (unchanged)" : "HYPOTHETICAL (isolated)"}.{" "}
                <button type="button" onClick={() => selectObject(parent.id)} className="cursor-pointer underline decoration-dotted hover:text-ink-muted">
                  Inspect parent
                </button>
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={parent === null}
                onClick={() => {
                  if (parent === null) return;
                  const ok = generateDebrisEventForParent(parent.id, {
                    eventType: eventType as "satellite-breakup" | "rocket-body-fragmentation" | "collision-generated" | "deliberate-release",
                    creationUnixSeconds: Math.floor(unixSeconds),
                    fragmentCount,
                    velocitySpreadMps,
                    seed,
                    massPerFragmentKg: modelMass ? massPerFragmentKg : null,
                  });
                  if (ok) setSelectedEventId(null);
                }}
                className={smallButtonClass(true)}
              >
                <ShieldAlert aria-hidden="true" className="h-3 w-3" />
                Generate simulated debris event
              </button>
              <button
                type="button"
                disabled={debrisEvents.length === 0}
                onClick={() => {
                  clearDebrisEvents();
                  setSelectedEventId(null);
                }}
                className={smallButtonClass()}
              >
                Clear all simulated debris
              </button>
            </div>
            {debrisError !== null ? (
              <p className="mt-1.5 rounded border border-warn/35 bg-warn/[0.05] px-2 py-1 text-[9px] text-warn">{debrisError}</p>
            ) : null}
          </>
        )}
      </SectionCard>

      {debrisEvents.length > 0 ? (
        <>
          <SectionCard
            title="Generated events & fragment registry"
            subtitle={`${debrisEvents.length} event(s), ${debrisFragmentObjects.length} fragment object(s) isolated from the real catalog. Select an event to inspect provenance.`}
            right={<BadgeChip tone="sim">SIMULATED</BadgeChip>}
          >
            <div className="max-h-[160px] space-y-1 overflow-y-auto">
              {debrisEvents.map((event) => (
                <button
                  key={event.id}
                  type="button"
                  onClick={() => setSelectedEventId(event.id)}
                  aria-pressed={event.id === effectiveEventId}
                  className={cn(
                    "block w-full cursor-pointer rounded border px-2 py-1.5 text-left transition-colors",
                    event.id === effectiveEventId
                      ? "border-violet-400/55 bg-violet-400/[0.08]"
                      : "border-line/60 bg-void/20 hover:border-line-strong",
                  )}
                >
                  <span className="flex flex-wrap items-center gap-1.5 text-[10px] text-ink">
                    <span className="font-medium">{event.parentObjectName}</span>
                    <BadgeChip tone="sim">GEN {event.generation}</BadgeChip>
                    <span className="text-[9px] text-ink-faint">{event.eventType}</span>
                  </span>
                  <span className="mt-0.5 block break-all font-mono text-[8px] text-ink-faint">
                    {event.id} · seed {event.seed} · {event.fragmentCountGenerated} fragment(s) · {formatUtcShort(event.creationUnixSeconds)}
                  </span>
                </button>
              ))}
            </div>
            {selectedEvent !== null ? (
              <div className="mt-2 rounded border border-line bg-void/25 p-2 text-[9px] leading-relaxed text-ink-muted">
                <div className="font-semibold text-ink">Event provenance</div>
                <dl className="mt-1 grid gap-x-4 sm:grid-cols-2">
                  <DataRow label="Event id" value={selectedEvent.id} />
                  <DataRow label="Event type" value={selectedEvent.eventType} />
                  <DataRow label="Parent" value={`${selectedEvent.parentObjectName} (${selectedEvent.parentOrigin})`} />
                  <DataRow label="Creation time" value={formatUtc(selectedEvent.creationUnixSeconds)} />
                  <DataRow label="Seed / spread" value={`${selectedEvent.seed} · ±${selectedEvent.velocitySpreadMps} m/s`} />
                  <DataRow label="Fragments generated" value={`${selectedEvent.fragmentCountGenerated} / ${selectedEvent.fragmentCountRequested}`} />
                  <DataRow label="Discarded re-entering" value={String(selectedEvent.discardedReenteredCount)} />
                  <DataRow label="Discarded invalid" value={String(selectedEvent.discardedInvalidCount)} />
                  <DataRow label="Propagation method" value="two-body-kepler-state (CALCULATED / SIMULATED)" />
                  <DataRow label="Historical event?" value="No — hypothetical simulation" />
                  {selectedEvent.causedByCollisionId !== null ? (
                    <DataRow label="Caused by modeled collision" value={selectedEvent.causedByCollisionId} />
                  ) : null}
                </dl>
                <p className="mt-1.5">{selectedEvent.provenanceNote}</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-ink-faint">
                  {selectedEvent.assumptions.map((assumption, index) => (
                    <li key={index}>{assumption}</li>
                  ))}
                </ul>
                <div className="mt-1.5">
                  <ConceptLinkButton explanationId="orbital-debris" />
                </div>
              </div>
            ) : null}
          </SectionCard>

          <SectionCard
            title="Bounded cascade model"
            subtitle="Secondary fragments are generated only when a modeled fragment–base-object encounter reaches the configured ASSUMED collision radius inside the screening window. No arbitrary explosion chains."
          >
            <div className="grid gap-2 sm:grid-cols-2">
              <NumberField
                label="Max cascade generations"
                value={maxGenerations}
                onCommit={setMaxGenerations}
                min={1}
                max={3}
                step={1}
                hint="Bounded 1–3 generation loop"
              />
              <NumberField
                label="Collision radius (ASSUMED)"
                value={collisionRadiusMeters}
                onCommit={setCollisionRadiusMeters}
                min={1}
                max={5000}
                step={1}
                unit="m"
                hint="Effective size threshold; not measured object dimensions"
              />
            </div>
            <p className="mt-1 text-[9px] leading-relaxed text-ink-faint">
              Defaults: 3,600 s screening window, 5,000 m search threshold, 30 s sample step, 10 secondary fragments per modeled collision,
              maximum 500 total fragments, deterministic seed 202613. Only fragment-versus-base-object encounters are screened.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={cascadeStatus === "running"}
                onClick={() => void runDebrisCascade({ maxGenerations, collisionRadiusMeters })}
                className={smallButtonClass()}
              >
                {cascadeStatus === "running" ? "Running bounded cascade…" : "Run bounded cascade"}
              </button>
              {cascadeResult !== null ? (
                <span className="text-[9px] text-ink-faint">
                  {cascadeResult.collisions.length} modeled collision-threshold encounter(s) · {cascadeResult.totalSecondaryFragments} secondary fragment(s) · total {cascadeResult.totalFragmentsAfterCascade} fragments
                </span>
              ) : null}
            </div>
            {cascadeError !== null ? (
              <p className="mt-1.5 rounded border border-warn/35 bg-warn/[0.05] px-2 py-1 text-[9px] text-warn">{cascadeError}</p>
            ) : null}
            {cascadeResult !== null ? (
              <div className="mt-2 rounded border border-line bg-void/25 p-2 text-[9px] leading-relaxed text-ink-muted">
                <div className="font-semibold text-ink">Cascade result · SIMULATED</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {cascadeResult.notes.map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
                {cascadeResult.collisions.length > 0 ? (
                  <ul className="mt-1.5 space-y-1">
                    {cascadeResult.collisions.slice(0, 8).map((collision, index) => (
                      <li key={`${collision.conjunctionId}-${index}`} className="rounded border border-line/60 bg-void/30 px-2 py-1">
                        <span className="font-mono text-ink">{formatUtcShort(collision.collisionUnixSeconds)}</span> ·{" "}
                        {collision.fragmentId} ↔ {collision.otherObjectId} · separation {collision.separationMeters.toFixed(1)} m ·{" "}
                        {collision.secondaryEventId !== null ? `secondary event ${collision.secondaryEventId}` : "no secondary fragments"}
                        <span className="block text-ink-faint">{collision.notes.join(" ")}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-ink-faint">
                  {cascadeResult.limitations.map((limitation, index) => (
                    <li key={index}>{limitation}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </SectionCard>

          <SectionCard
            title="Immediate environmental consequences"
            subtitle="Actual population, region density, broad-phase screening workload and new close approaches computed from the selected event's fragments. Long-term consequences are in the Sustainability tab."
          >
            <button
              type="button"
              disabled={selectedEvent === null || debrisImpactStatus === "running"}
              onClick={() => {
                if (selectedEvent !== null) void analyzeDebrisImpact(selectedEvent.id);
              }}
              className={smallButtonClass()}
            >
              {debrisImpactStatus === "running" ? "Analyzing impact…" : "Analyze immediate impact (6 h, 50 km, 120-pair cap)"}
            </button>
            {debrisImpactError !== null ? (
              <p className="mt-1.5 rounded border border-warn/35 bg-warn/[0.05] px-2 py-1 text-[9px] text-warn">{debrisImpactError}</p>
            ) : null}
            {impactReport !== undefined ? (
              <div className="mt-2 space-y-2">
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  <ImpactStat label="Objects before → after" value={`${impactReport.populationBefore} → ${impactReport.populationAfter}`} />
                  <ImpactStat label="Main affected region" value={impactReport.regionId} />
                  <ImpactStat label="Fragments in region" value={String(impactReport.populationIncreaseInRegion)} />
                  <ImpactStat label="New close approaches" value={String(impactReport.newConjunctionCount)} />
                  <ImpactStat
                    label="Local density before"
                    value={impactReport.localDensityBeforePerMillionKm3 !== null ? `${impactReport.localDensityBeforePerMillionKm3.toExponential(2)} /10⁶ km³` : "—"}
                  />
                  <ImpactStat
                    label="Local density after"
                    value={impactReport.localDensityAfterPerMillionKm3 !== null ? `${impactReport.localDensityAfterPerMillionKm3.toExponential(2)} /10⁶ km³` : "—"}
                  />
                  <ImpactStat label="Possible pairs increase" value={`+${impactReport.candidatePairIncrease}`} />
                  <ImpactStat
                    label="Broad-phase candidates"
                    value={`${impactReport.screenedPairCountBefore} → ${impactReport.screenedPairCountAfter}`}
                  />
                </div>
                <p className="rounded border border-line bg-void/25 px-2 py-1.5 text-[9px] leading-relaxed text-ink-muted">
                  {impactReport.screeningWorkloadNote} {impactReport.longTermNote}
                </p>
                {impactReport.newConjunctions.length > 0 ? (
                  <ul className="max-h-[150px] space-y-1 overflow-y-auto">
                    {impactReport.newConjunctions.slice(0, 6).map((record) => (
                      <li key={record.id} className="rounded border border-line/60 bg-void/25 px-2 py-1 text-[9px] text-ink-muted">
                        {record.first.name} ↔ {record.second.name} · {record.minimumSeparationMeters >= 1000 ? `${(record.minimumSeparationMeters / 1000).toFixed(2)} km` : `${record.minimumSeparationMeters.toFixed(1)} m`} ·{" "}
                        {(record.relativeVelocityMetersPerSecond / 1000).toFixed(2)} km/s · {formatUtcShort(record.closestApproachUnixSeconds)} · geometric
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[9px] text-ink-faint">
                    No new fragment–target close approach was found within the bounded screening cap and window. Zero results apply only to this screened selection.
                  </p>
                )}
                <ul className="list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-faint">
                  {impactReport.notes.map((note, index) => (
                    <li key={index}>{note}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
                Click the analysis button to screen fragments against up to 120 broad-phase candidate pairs with real propagated
                positions. This calculation can take a moment; it uses a bounded target-pair cap and reports when the cap is hit.
              </p>
            )}
          </SectionCard>
        </>
      ) : null}
    </div>
  );
}

function ImpactStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-line bg-void/30 px-2 py-1.5">
      <div className="text-[8px] uppercase tracking-[0.06em] text-ink-faint">{label}</div>
      <div className="mt-0.5 break-words font-mono text-[10px] text-ink">{value}</div>
    </div>
  );
}

export function EnvironmentPanel() {
  const [subTab, setSubTab] = useState<EnvironmentSubTab>("catalog");
  const subs: readonly { id: EnvironmentSubTab; label: string; icon: typeof Database }[] = [
    { id: "catalog", label: "Catalog & inspector", icon: Database },
    { id: "density", label: "Density & congestion", icon: Layers },
    { id: "debris", label: "Debris lab", icon: ShieldAlert },
  ];
  return (
    <div className="space-y-2.5">
      <div role="tablist" aria-label="Orbital Environment sections" className="flex flex-wrap gap-1 rounded-md border border-line bg-panel/40 p-1">
        {subs.map((sub) => {
          const Icon = sub.icon;
          const active = subTab === sub.id;
          return (
            <button
              key={sub.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(sub.id)}
              className={cn(
                "inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded px-2 py-1.5 text-[10px] font-medium transition-colors",
                active ? "bg-accent/[0.14] text-accent-strong" : "text-ink-muted hover:bg-white/[0.04] hover:text-ink",
              )}
            >
              <Icon aria-hidden="true" className="h-3 w-3" />
              {sub.label}
            </button>
          );
        })}
      </div>
      {subTab === "catalog" ? <CatalogTab /> : null}
      {subTab === "density" ? <DensityTab /> : null}
      {subTab === "debris" ? <DebrisTab /> : null}
    </div>
  );
}

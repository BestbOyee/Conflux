"use client";

import { useState } from "react";
import { Database, RefreshCcw, Upload } from "lucide-react";
import { DATA_SOURCE_INFO } from "@/lib/real-world/data-sources/DataSourceRegistry";
import { BUNDLED_GP_SNAPSHOT_ENTRIES } from "@/lib/real-world/data-sources/bundledSnapshot";
import { CATEGORY_OPTIONS } from "@/lib/real-world/catalog/CatalogSearch";
import { useRealWorldStore } from "@/store/realWorldStore";
import { cn } from "@/lib/utils/cn";
import type { RealSatelliteCategory } from "@/types/realWorld";
import {
  DataLabelBadge,
  EmptyNote,
  InlineNotice,
  SectionCard,
  deliveryLabel,
  formatUtc,
  smallButtonClass,
  smallInputClass,
} from "./ui";

export function SourcePanel() {
  const catalog = useRealWorldStore((state) => state.catalog);
  const catalogMessage = useRealWorldStore((state) => state.catalogMessage);
  const catalogDegraded = useRealWorldStore((state) => state.catalogDegraded);
  const catalogErrors = useRealWorldStore((state) => state.catalogErrors);
  const catalogSourceId = useRealWorldStore((state) => state.catalogSourceId);
  const loadCatalog = useRealWorldStore((state) => state.loadCatalog);
  const importTle = useRealWorldStore((state) => state.importTle);
  const [tleText, setTleText] = useState("");
  const [importCategory, setImportCategory] = useState<RealSatelliteCategory>("communication");
  const [importMessage, setImportMessage] = useState("");

  const source = catalog?.source ?? null;

  const handleImport = (): void => {
    if (tleText.trim().length === 0) {
      setImportMessage("Paste one or more TLE/3LE records first.");
      return;
    }
    importTle(tleText, importCategory);
    const state = useRealWorldStore.getState();
    if (state.catalog !== null && state.catalog.catalogId === "tle-import-catalog") {
      setImportMessage(`${state.catalogMessage} Imported category is an ASSUMED label; TLE does not carry category metadata.`);
      setTleText("");
    } else {
      setImportMessage(state.catalogMessage);
    }
  };

  return (
    <div className="space-y-3">
      <SectionCard title="Data source information" subtitle="Where the orbital data comes from and what it can and cannot provide.">
        {source === null ? (
          <EmptyNote>No catalog loaded yet. Use one of the source actions below.</EmptyNote>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-ink">{source.name}</span>
              <span className="cf-badge">{deliveryLabel(catalog?.dataMode ?? null)}</span>
              {catalogDegraded ? <span className="cf-badge cf-badge-degraded">Degraded / fallback</span> : null}
            </div>
            <p className="mt-1 text-[10px] leading-relaxed text-ink-muted">{source.provides}</p>
            <dl className="mt-2 space-y-1 text-[10px]">
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Source URL</dt>
                <dd className="break-all text-right font-mono text-[9px] text-ink-muted">{source.url}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Data mode</dt>
                <dd className="text-right text-ink-muted">{deliveryLabel(catalog?.dataMode ?? null)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Last retrieval/snapshot</dt>
                <dd className="text-right font-mono text-[9px] text-ink-muted">{formatUtc(catalog?.retrievedAtUnixSeconds ?? Number.NaN)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Records loaded / rejected</dt>
                <dd className="text-right font-mono text-[9px] text-ink-muted">
                  {catalog?.records.length ?? 0} / {catalog?.rejected.length ?? 0}
                  {(catalog?.duplicatesRemoved ?? 0) > 0 ? ` · ${catalog?.duplicatesRemoved} duplicates removed` : ""}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-ink-faint">Retrieval method</dt>
                <dd className="max-w-[65%] text-right text-[9px] leading-relaxed text-ink-muted">{source.retrievalMethod}</dd>
              </div>
            </dl>
            {catalog !== null && catalog.records.length > 0 ? (
              <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
                Oldest element freshness:{" "}
                {(() => {
                  const worst = [...catalog.records].sort(
                    (a, b) => b.freshness.elementAgeSeconds - a.freshness.elementAgeSeconds,
                  )[0];
                  return worst === undefined
                    ? "—"
                    : `${worst.name}: ${worst.freshness.note}`;
                })()}
              </p>
            ) : null}
            {source.usageNote.length > 0 ? (
              <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">{source.usageNote}</p>
            ) : null}
          </>
        )}
        {catalogMessage.length > 0 ? (
          <div className="mt-2">
            <InlineNotice tone={catalogDegraded ? "warn" : "info"}>{catalogMessage}</InlineNotice>
          </div>
        ) : null}
        {catalogErrors.length > 0 ? (
          <details className="mt-1.5 rounded border border-line bg-void/25 px-2 py-1.5">
            <summary className="cursor-pointer text-[10px] font-medium text-ink-muted">
              Request / validation messages ({catalogErrors.length})
            </summary>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[9px] leading-relaxed text-ink-faint">
              {catalogErrors.map((entry, index) => (
                <li key={`${index}-${entry}`}>{entry}</li>
              ))}
            </ul>
          </details>
        ) : null}

        <div className="mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => void loadCatalog({ forceRefresh: true, sourceId: "celestrak" })}
            className={smallButtonClass(catalogSourceId === "celestrak")}
          >
            <RefreshCcw aria-hidden="true" className="h-3 w-3" />
            {catalogSourceId === "celestrak" ? "Refresh CelesTrak" : "Use CelesTrak"}
          </button>
          <button
            type="button"
            onClick={() => void loadCatalog({ forceRefresh: true, sourceId: "spacetrack" })}
            className={smallButtonClass(catalogSourceId === "spacetrack")}
            title="Server-side optional Space-Track source; requires SPACETRACK_USERNAME and SPACETRACK_PASSWORD"
          >
            <Database aria-hidden="true" className="h-3 w-3" />
            {catalogSourceId === "spacetrack" ? "Refresh Space-Track" : "Use Space-Track"}
          </button>
          <button
            type="button"
            onClick={() => void loadCatalog({ forceRefresh: false, sourceId: "bundled-snapshot" })}
            className={smallButtonClass()}
            title="Load the fixed bundled offline snapshot; clearly labeled not live"
          >
            Bundled offline snapshot
          </button>
        </div>
        <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
          CelesTrak is requested server-side with a 2-hour cache per source. Space-Track is optional and uses only
          server environment variables <span className="font-mono">SPACETRACK_USERNAME</span> and{" "}
          <span className="font-mono">SPACETRACK_PASSWORD</span>; credentials are never sent to the browser or stored in
          the catalog. The bundled snapshot contains {BUNDLED_GP_SNAPSHOT_ENTRIES.length} objects retrieved 2026-12-24
          and is shown as <span className="font-semibold">bundled-fallback</span>, never as live data.
        </p>
      </SectionCard>

      <SectionCard title="Label meanings" subtitle="How CONFLUX keeps real data separate from calculations and assumptions.">
        <ul className="space-y-1.5 text-[10px] leading-relaxed text-ink-muted">
          <li><DataLabelBadge label="REAL DATA" /> Directly retrieved from an identified source: orbital elements, epoch, catalog id, retrieval metadata.</li>
          <li><DataLabelBadge label="CALCULATED" /> Derived by documented formulas/models: SGP4 positions, altitude, period, orbit class, pass windows, single-snapshot geometric coverage, analytics.</li>
          <li><DataLabelBadge label="SIMULATED" /> Produced by the existing CONFLUX simulation engine on a scenario, saved design or isolated Digital Twin.</li>
          <li><DataLabelBadge label="ASSUMED" /> Illustrative or user-defined values not known from the source: observer city coordinates, Digital Twin communication/power/station parameters, initial simulated availability, custom constellation, imported TLE category.</li>
        </ul>
        <p className="mt-2 text-[9px] leading-relaxed text-ink-faint">
          Public orbital data does not provide access to classified, private or internal satellite information. It
          does not reveal operational condition, communication capacity, power reserves, mission priorities, actual
          network links or internal failures.
        </p>
      </SectionCard>

      <SectionCard title="Source limitations" subtitle="What affects accuracy and what CONFLUX cannot claim.">
        <ul className="list-disc space-y-1 pl-4 text-[9px] leading-relaxed text-ink-faint">
          {(source?.limitations ?? Object.values(DATA_SOURCE_INFO).flatMap((item) => item.limitations)).map((limitation) => (
            <li key={limitation}>{limitation}</li>
          ))}
          <li>
            SGP4 returns TEME coordinates. CONFLUX converts TEME to ECEF with the platform GMST rotation and treats TEME
            as the existing ECI frame; true TEME/J2000 precession, nutation and frame bias are not applied (about 0.4° in
            2026). Polar motion, UT1−UTC and WGS-84 ellipsoidal height are not modeled.
          </li>
          <li>
            Pass predictions are geometric above a minimum elevation. They ignore terrain, buildings, refraction,
            sunlight for optical visibility and communication link budgets.
          </li>
          <li>
            The catalog is a small curated selection, not a complete satellite catalog. Analytics describe only loaded
            records.
          </li>
        </ul>
      </SectionCard>

      <SectionCard
        title="Import local TLE text"
        subtitle="Optional offline import: 2LE or 3LE text with 5-digit NORAD ids and valid checksums. No network request."
        right={<DataLabelBadge label="ASSUMED" />}
      >
        <label htmlFor="rw-tle-text" className="mb-1 block text-[10px] text-ink-muted">
          TLE / 3LE text
        </label>
        <textarea
          id="rw-tle-text"
          value={tleText}
          onChange={(event) => setTleText(event.target.value)}
          rows={5}
          placeholder={"ISS (ZARYA)\n1 25544U 98067A   ...\n2 25544  51.6 ..."}
          className="w-full rounded border border-line bg-void/50 p-2 font-mono text-[9px] text-ink outline-none focus:border-accent/60"
        />
        <div className="mt-1.5 flex flex-wrap items-end gap-2">
          <label className="text-[9px] text-ink-faint">
            Category for imported satellites (ASSUMED)
            <select
              value={importCategory}
              onChange={(event) => setImportCategory(event.target.value as RealSatelliteCategory)}
              className={cn(smallInputClass(), "mt-0.5 min-w-[150px]")}
            >
              {CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={handleImport} className={smallButtonClass()}>
            <Upload aria-hidden="true" className="h-3 w-3" />
            Import TLE
          </button>
        </div>
        {importMessage.length > 0 ? <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">{importMessage}</p> : null}
        <p className="mt-1.5 text-[9px] leading-relaxed text-ink-faint">
          TLE format supports only five-character catalog numbers (Alpha-5 is not decoded by this parser); OMM JSON
          from CelesTrak supports larger identifiers such as 100057. Invalid lines and checksum mismatches are rejected
          and listed in the source panel.
        </p>
      </SectionCard>
    </div>
  );
}
